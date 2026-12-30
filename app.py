import base64
from datetime import datetime, timezone
import hashlib
import io
import json
import os
import shutil
import tarfile
import tempfile
import uuid
import urllib.error
import urllib.parse
import urllib.request

from flask import Flask, jsonify, render_template, request, send_from_directory

app = Flask(__name__)

tangkap = 0
ambil_otomatis = False
kategori_rekaman = None

folder_foto = os.environ.get('FOLDER_FOTO', '/tmp/hasil_foto')
folder_dataset = {
    'aman': os.path.join(folder_foto, 'aman'),
    'tidak_aman': os.path.join(folder_foto, 'tidak_aman'),
}
batas_bytes = 500 * 1024 * 1024

os.makedirs(folder_foto, exist_ok=True)
for folder in folder_dataset.values():
    os.makedirs(folder, exist_ok=True)


def hitung_ukuran():
    ukuran = 0
    for root, _, files in os.walk(folder_foto):
        for nama in files:
            if nama.endswith('.png'):
                ukuran += os.path.getsize(os.path.join(root, nama))
    return ukuran


ukuran_sekarang = hitung_ukuran()


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/mulai', methods=['POST'])
def mulai():
    global ambil_otomatis, kategori_rekaman
    data = request.get_json(silent=True) or {}
    kategori = data.get('kategori')
    if kategori not in folder_dataset:
        return jsonify({
            'status': 'error',
            'message': 'Pilih kategori Aman atau Tidak aman sebelum merekam.'
        }), 400

    kategori_rekaman = kategori
    ambil_otomatis = True
    return jsonify({'status': 'mulai', 'kategori': kategori})


@app.route('/berhenti', methods=['POST'])
def berhenti():
    global ambil_otomatis
    ambil_otomatis = False
    return jsonify({'status': 'berhenti'})


@app.route('/hapus', methods=['POST'])
def hapus():
    global tangkap, ambil_otomatis, ukuran_sekarang, kategori_rekaman
    ambil_otomatis = False
    for nama_folder in folder_dataset.values():
        shutil.rmtree(nama_folder, ignore_errors=True)
        os.makedirs(nama_folder, exist_ok=True)
    for f in os.listdir(folder_foto):
        path = os.path.join(folder_foto, f)
        if os.path.isfile(path) and (f.endswith('.png') or f.endswith('.tar')):
            os.remove(path)
    tangkap = 0
    ukuran_sekarang = 0
    kategori_rekaman = None
    return jsonify({'status': 'terhapus'})


@app.route('/daftar_foto')
def daftar_foto():
    files = []
    for kategori, folder in [('belum_diberi_label', folder_foto), *folder_dataset.items()]:
        if kategori == 'belum_diberi_label':
            paths = [os.path.join(folder, f) for f in os.listdir(folder)
                     if f.endswith('.png') and os.path.isfile(os.path.join(folder, f))]
        else:
            paths = [os.path.join(folder, f) for f in os.listdir(folder)
                     if f.endswith('.png')]
        for path in paths:
            files.append({
                'filename': os.path.basename(path),
                'kategori': kategori,
                'url_kategori': '' if kategori == 'belum_diberi_label' else kategori,
                'modified': os.path.getmtime(path),
            })
    files.sort(key=lambda item: item['modified'], reverse=True)
    return jsonify({
        'foto': files,
        'total_bytes': ukuran_sekarang,
        'batas_bytes': batas_bytes,
        'penuh': ukuran_sekarang >= batas_bytes,
        'jumlah_aman': sum(item['kategori'] == 'aman' for item in files),
        'jumlah_tidak_aman': sum(item['kategori'] == 'tidak_aman' for item in files),
        'jumlah_belum_diberi_label': sum(item['kategori'] == 'belum_diberi_label' for item in files),
    })


@app.route('/label_foto', methods=['POST'])
def label_foto():
    data = request.get_json(silent=True) or {}
    nama = os.path.basename(data.get('filename', ''))
    kategori = data.get('kategori')
    if kategori not in folder_dataset:
        return jsonify({'status': 'error', 'message': 'Kategori harus aman atau tidak_aman.'}), 400

    sumber = os.path.join(folder_foto, nama)
    if not os.path.isfile(sumber):
        for folder in folder_dataset.values():
            kandidat = os.path.join(folder, nama)
            if os.path.isfile(kandidat):
                sumber = kandidat
                break
    if not os.path.isfile(sumber):
        return jsonify({'status': 'error', 'message': 'Foto tidak ditemukan.'}), 404

    tujuan = os.path.join(folder_dataset[kategori], nama)
    os.replace(sumber, tujuan)
    return jsonify({'status': 'ok', 'filename': nama, 'kategori': kategori})


def load_env():
    if os.path.exists('.env'):
        with open('.env') as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    k, v = line.split('=', 1)
                    os.environ.setdefault(k.strip(), v.strip())


load_env()
B2_KEY_ID = os.environ.get('B2_KEY_ID', '')
B2_APP_KEY = os.environ.get('B2_APP_KEY', '')


def buka_url(req):
    try:
        return urllib.request.urlopen(req, timeout=20)
    except urllib.error.URLError:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        return opener.open(req, timeout=20)


def b2_request(url, data=None, headers=None):
    method = 'POST' if data is not None else 'GET'
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    with buka_url(req) as resp:
        return json.loads(resp.read().decode('utf-8'))


def b2_upload_bytes(auth, nama, isi_file, content_type):
    upload_info = b2_request(
        f"{auth['api_url']}/b2api/v2/b2_get_upload_url",
        data=json.dumps({'bucketId': auth['bucket_id']}).encode('utf-8'),
        headers={'Authorization': auth['auth_token'], 'Content-Type': 'application/json'}
    )
    sha1 = hashlib.sha1(isi_file).hexdigest()
    req = urllib.request.Request(
        upload_info['uploadUrl'],
        data=isi_file,
        method='POST',
        headers={
            'Authorization': upload_info['authorizationToken'],
            'X-Bz-File-Name': urllib.parse.quote(nama),
            'Content-Type': content_type,
            'X-Bz-Content-Sha1': sha1
        }
    )
    with buka_url(req) as response:
        if response.status != 200:
            raise ValueError(f'Upload gagal untuk {nama}')


b2_cache = {}


def upload_to_b2(path, nama, content_type):
    with open(path, 'rb') as file:
        isi_file = file.read()

    try:
        b2_upload_bytes(get_b2_auth(), nama, isi_file, content_type)
    except urllib.error.HTTPError as error:
        if error.code != 401:
            raise
        b2_cache.clear()
        b2_upload_bytes(get_b2_auth(), nama, isi_file, content_type)
def get_b2_auth():
    if 'auth' in b2_cache:
        return b2_cache['auth']
    if not B2_KEY_ID or not B2_APP_KEY:
        raise ValueError('B2_KEY_ID atau B2_APP_KEY belum diatur di Environment Variables.')

    auth_str = base64.b64encode(f'{B2_KEY_ID}:{B2_APP_KEY}'.encode('utf-8')).decode('utf-8')
    auth_data = b2_request(
        'https://api.backblazeb2.com/b2api/v2/b2_authorize_account',
        headers={'Authorization': f'Basic {auth_str}'}
    )

    api_url = auth_data['apiUrl']
    auth_token = auth_data['authorizationToken']
    bucket_id = auth_data.get('allowed', {}).get('bucketId')

    if not bucket_id:
        buckets = b2_request(
            f'{api_url}/b2api/v2/b2_list_buckets',
            data=json.dumps({'accountId': auth_data['accountId']}).encode('utf-8'),
            headers={'Authorization': auth_token, 'Content-Type': 'application/json'}
        ).get('buckets', [])
        if not buckets:
            raise ValueError('Bucket Backblaze B2 tidak ditemukan.')
        bucket_id = buckets[0]['bucketId']

    b2_cache['auth'] = {
        'account_id': auth_data['accountId'],
        'api_url': api_url,
        'auth_token': auth_token,
        'bucket_id': bucket_id
    }
    return b2_cache['auth']


@app.route('/b2_upload_one', methods=['POST'])
def b2_upload_one():
    data = request.get_json(silent=True) or {}
    nama = os.path.basename(data.get('filename', ''))
    path = os.path.join(folder_foto, nama)
    if not nama or not os.path.isfile(path):
        return jsonify({'status': 'error', 'message': 'File tidak ditemukan.'}), 404

    try:
        upload_to_b2(path, nama, 'image/png')
        return jsonify({'status': 'ok', 'filename': nama})
    except urllib.error.HTTPError as e:
        detail = e.read().decode('utf-8', errors='ignore')
        return jsonify({'status': 'error', 'message': f'Upload gagal: HTTP {e.code} {detail}'}), e.code
    except Exception as e:
        return jsonify({'status': 'error', 'message': f'Upload gagal: {e}'}), 500


@app.route('/b2_get_upload', methods=['POST'])
def b2_get_upload():
    data = request.get_json(silent=True) or {}
    nama = os.path.basename(data.get('filename', '') or '')
    if not nama:
        nomor = datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')
        nama = f'dataset_{nomor}_{uuid.uuid4().hex[:6]}.tar'

    try:
        auth = get_b2_auth()
        if not b2_cache.get('cors_checked'):
            try:
                b2_request(
                    f"{auth['api_url']}/b2api/v2/b2_update_bucket",
                    data=json.dumps({
                        'accountId': auth['account_id'],
                        'bucketId': auth['bucket_id'],
                        'corsRules': [{
                            'corsRuleName': 'allowBrowserUpload',
                            'allowedOrigins': ['*'],
                            'allowedOperations': ['b2_upload_file'],
                            'allowedHeaders': ['authorization', 'content-type', 'x-bz-file-name', 'x-bz-content-sha1'],
                            'maxAgeSeconds': 3600,
                        }],
                    }).encode('utf-8'),
                    headers={'Authorization': auth['auth_token'], 'Content-Type': 'application/json'}
                )
            except Exception:
                pass
            b2_cache['cors_checked'] = True

        upload_info = b2_request(
            f"{auth['api_url']}/b2api/v2/b2_get_upload_url",
            data=json.dumps({'bucketId': auth['bucket_id']}).encode('utf-8'),
            headers={'Authorization': auth['auth_token'], 'Content-Type': 'application/json'}
        )
        return jsonify({
            'uploadUrl': upload_info['uploadUrl'],
            'authorizationToken': upload_info['authorizationToken'],
            'fileName': f'dataset/{nama}',
        })
    except urllib.error.HTTPError as e:
        detail = e.read().decode('utf-8', errors='ignore')
        return jsonify({'status': 'error', 'message': f'Gagal menyiapkan upload: HTTP {e.code} {detail}'}), e.code
    except Exception as e:
        return jsonify({'status': 'error', 'message': f'Gagal menyiapkan upload: {e}'}), 500


@app.route('/b2_upload_tar', methods=['POST'])
def b2_upload_tar():
    tar_file = request.files.get('file')
    if not tar_file:
        return jsonify({'status': 'error', 'message': 'File .tar tidak ditemukan.'}), 400

    nama = os.path.basename(tar_file.filename or 'dataset.tar')
    isi_tar = tar_file.read()
    nama_b2 = f'dataset/{nama}'

    try:
        try:
            b2_upload_bytes(get_b2_auth(), nama_b2, isi_tar, 'application/x-tar')
        except urllib.error.HTTPError as error:
            if error.code != 401:
                raise
            b2_cache.clear()
            b2_upload_bytes(get_b2_auth(), nama_b2, isi_tar, 'application/x-tar')
        return jsonify({'status': 'ok', 'filename': nama, 'file': nama_b2})
    except urllib.error.HTTPError as e:
        detail = e.read().decode('utf-8', errors='ignore')
        return jsonify({'status': 'error', 'message': f'Upload gagal: HTTP {e.code} {detail}'}), e.code
    except Exception as e:
        return jsonify({'status': 'error', 'message': f'Upload gagal: {e}'}), 500


def buat_arsip_tar_dari_bytes(kategori, photos):
    """
    Membuat file .tar dari list photo dalam memori.
    photos: list of {'filename': str, 'data': bytes} dalam kategori yang sama.
    Returns: (bytes_isi_tar, nama_arsip)
    """
    # Buat tarfile di memori
    tar_io = io.BytesIO()
    with tarfile.open(fileobj=tar_io, mode='w') as tar:
        for photo in photos:
            info = tarfile.TarInfo(name=f'{kategori}/{photo["filename"]}')
            info.size = len(photo['data'])
            tar.addfile(info, io.BytesIO(photo['data']))
    # Ambil bytes dari tar
    tar_bytes = tar_io.getvalue()
    # Nama arsip: kategori_timestamp_8hex.tar
    nomor_upload = datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')
    nomor_upload += f'_{uuid.uuid4().hex[:8]}'
    nama_arsip = f'{kategori}_{nomor_upload}.tar'
    return tar_bytes, nama_arsip


@app.route('/b2_upload_image', methods=['POST'])
def b2_upload_image():
    """
    Terima semua foto base64 sekaligus, kelompokkan per kategori,
    lalu buat .tar per kategori dan unggah ke Backblaze B2.
    Payload JSON: { "photos": [ {filename, data: "data:image...", kategori}, ...] }
    """
    data = request.get_json(silent=True) or {}
    photos = data.get('photos', [])

    if not isinstance(photos, list) or not photos:
        return jsonify({'status': 'error', 'message': 'Payload "photos" harus berupa list yang berisi minimal satu foto.'}), 400

    foto_aman = []
    foto_tidak_aman = []

    for p in photos:
        if not isinstance(p, dict):
            return jsonify({'status': 'error', 'message': 'Setiap elemen photos harus berupa object.'}), 400
        kategori = p.get('kategori')
        nama = os.path.basename(p.get('filename', '') or '')
        isi_data = p.get('data', '') or ''
        if kategori not in folder_dataset:
            return jsonify({'status': 'error', 'message': f'Kategori harus aman atau tidak_aman, got: {kategori}'}), 400
        if not nama or not isinstance(isi_data, str) or not isi_data.startswith('data:image/') or ',' not in isi_data:
            return jsonify({'status': 'error', 'message': 'Format foto harus berupa data URL gambar.'}), 400
        foto = {
            'filename': nama,
            'data': base64.b64decode(isi_data.split(',', 1)[1], validate=True),
        }
        if kategori == 'aman':
            foto_aman.append(foto)
        else:
            foto_tidak_aman.append(foto)

    results = []
    try:
        for kategori, daftar_foto in (('aman', foto_aman), ('tidak_aman', foto_tidak_aman)):
            if not daftar_foto:
                continue
            tar_bytes, nama_arsip = buat_arsip_tar_dari_bytes(kategori, daftar_foto)
            nama_b2 = f'dataset/{kategori}/{nama_arsip}'
            path_arsip = os.path.join(tempfile.gettempdir(), nama_arsip)
            try:
                with open(path_arsip, 'wb') as file:
                    file.write(tar_bytes)
                upload_to_b2(path_arsip, nama_b2, 'application/x-tar')
                results.append({'kategori': kategori, 'filename': nama_arsip, 'file': nama_b2, 'status': 'ok'})
            finally:
                if os.path.isfile(path_arsip):
                    os.remove(path_arsip)
    except urllib.error.HTTPError as e:
        detail = e.read().decode('utf-8', errors='ignore')
        return jsonify({'status': 'error', 'message': f'Upload gagal: HTTP {e.code} {detail}'}), e.code
    except Exception as e:
        return jsonify({'status': 'error', 'message': f'Upload gagal: {e}'}), 500

    return jsonify({'status': 'ok', 'results': results})


@app.route('/b2_upload_dataset', methods=['POST'])
def b2_upload_dataset():
    data = request.get_json(silent=True) or {}
    kategori = data.get('kategori')
    if kategori not in folder_dataset:
        return jsonify({
            'status': 'error',
            'message': 'Pilih kategori Aman atau Tidak aman sebelum upload.'
        }), 400

    folder = folder_dataset[kategori]
    foto = [
        nama for nama in os.listdir(folder)
        if nama.endswith('.png') and os.path.isfile(os.path.join(folder, nama))
    ]
    if not foto:
        return jsonify({
            'status': 'error',
            'message': f'Belum ada foto di folder {kategori}.'
        }), 400

    nomor_upload = datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')
    nomor_upload += f'_{uuid.uuid4().hex[:8]}'
    nama_arsip = f'{kategori}_{nomor_upload}.tar'
    path_arsip = os.path.join(folder_foto, nama_arsip)
    nama_b2 = f'dataset/{kategori}/{nama_arsip}'

    try:
        with tarfile.open(path_arsip, 'w') as tar:
            tar.add(folder, arcname=kategori)
        upload_to_b2(path_arsip, nama_b2, 'application/x-tar')
        return jsonify({
            'status': 'ok',
            'kategori': kategori,
            'filename': nama_arsip,
            'file': nama_b2,
        })
    except urllib.error.HTTPError as e:
        detail = e.read().decode('utf-8', errors='ignore')
        return jsonify({'status': 'error', 'message': f'Upload gagal: HTTP {e.code} {detail}'}), e.code
    except Exception as e:
        return jsonify({'status': 'error', 'message': f'Upload gagal: {e}'}), 500
    finally:
        if os.path.isfile(path_arsip):
            os.remove(path_arsip)


@app.route('/hasil_foto/<path:lokasi>')
def tampil_foto(lokasi):
    bagian = lokasi.split('/', 1)
    if len(bagian) == 2 and bagian[0] in folder_dataset:
        return send_from_directory(folder_dataset[bagian[0]], bagian[1])
    return send_from_directory(folder_foto, os.path.basename(lokasi))


if __name__ == '__main__':
    app.run(debug=False)
