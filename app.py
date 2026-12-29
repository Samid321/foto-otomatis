from flask import Flask, render_template, Response, jsonify, send_from_directory, request
import cv2
import os
import json
import base64
import hashlib
import urllib.request
import urllib.parse
import urllib.error

app = Flask(__name__)

camera = cv2.VideoCapture(0)
tangkap = 0
ambil_otomatis = False

folder_foto = '/tmp/hasil_foto'
os.makedirs(folder_foto, exist_ok=True)

# Batas /tmp Vercel gratis adalah 500 MB
BATAS_BYTES = 500 * 1024 * 1024


def hitung_ukuran():
    total = 0
    for f in os.listdir(folder_foto):
        if f.endswith('.png'):
            total += os.path.getsize(os.path.join(folder_foto, f))
    return total


ukuran_sekarang = hitung_ukuran()


def generate_frames():
    global tangkap, ambil_otomatis, ukuran_sekarang
    while True:
        has_frame, frame = camera.read()
        if not has_frame:
            break

        frame = cv2.flip(frame, 1)

        if ambil_otomatis:
            if ukuran_sekarang >= BATAS_BYTES:
                ambil_otomatis = False
            else:
                nama_file = os.path.join(folder_foto, f'gambar{tangkap}.png')
                cv2.imwrite(nama_file, frame)
                ukuran_sekarang += os.path.getsize(nama_file)
                tangkap += 1

        ret, buffer = cv2.imencode('.jpg', frame)
        frame_bytes = buffer.tobytes()

        yield (b'--frame\r\n'
               b'Content-Type: image/jpeg\r\n\r\n' + frame_bytes + b'\r\n')


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/video_feed')
def video_feed():
    return Response(generate_frames(), mimetype='multipart/x-mixed-replace; boundary=frame')


@app.route('/mulai', methods=['POST'])
def mulai():
    global ambil_otomatis
    ambil_otomatis = True
    return jsonify({'status': 'mulai'})


@app.route('/berhenti', methods=['POST'])
def berhenti():
    global ambil_otomatis
    ambil_otomatis = False
    return jsonify({'status': 'berhenti'})


@app.route('/hapus', methods=['POST'])
def hapus():
    global tangkap, ambil_otomatis, ukuran_sekarang
    ambil_otomatis = False
    for f in os.listdir(folder_foto):
        if f.endswith('.png'):
            os.remove(os.path.join(folder_foto, f))
    tangkap = 0
    ukuran_sekarang = 0
    return jsonify({'status': 'terhapus'})


@app.route('/daftar_foto')
def daftar_foto():
    files = [f for f in os.listdir(folder_foto) if f.endswith('.png')]
    files.sort(key=lambda x: os.path.getmtime(os.path.join(folder_foto, x)), reverse=True)
    return jsonify({
        'foto': files,
        'total_bytes': ukuran_sekarang,
        'batas_bytes': BATAS_BYTES,
        'penuh': ukuran_sekarang >= BATAS_BYTES
    })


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
        # Coba langsung tanpa proxy environment jika koneksi ditolak
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        return opener.open(req, timeout=20)


def b2_request(url, data=None, headers=None):
    req = urllib.request.Request(url, data=data, headers=headers or {}, method='POST' if data is not None else 'GET')
    with buka_url(req) as resp:
        return json.loads(resp.read().decode('utf-8'))


b2_cache = {}


def get_b2_auth():
    if 'auth' in b2_cache:
        return b2_cache['auth']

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
    if not nama or not os.path.exists(path):
        return jsonify({'status': 'error', 'message': 'File tidak ditemukan.'}), 404

    tahap = 'b2_authorize_account'
    try:
        auth = get_b2_auth()
        tahap = 'b2_get_upload_url'
        try:
            upload_info = b2_request(
                f"{auth['api_url']}/b2api/v2/b2_get_upload_url",
                data=json.dumps({'bucketId': auth['bucket_id']}).encode('utf-8'),
                headers={'Authorization': auth['auth_token'], 'Content-Type': 'application/json'}
            )
        except urllib.error.HTTPError as e:
            if e.code == 401:
                b2_cache.clear()
                auth = get_b2_auth()
                upload_info = b2_request(
                    f"{auth['api_url']}/b2api/v2/b2_get_upload_url",
                    data=json.dumps({'bucketId': auth['bucket_id']}).encode('utf-8'),
                    headers={'Authorization': auth['auth_token'], 'Content-Type': 'application/json'}
                )
            else:
                raise

        tahap = 'b2_upload_file'
        with open(path, 'rb') as fp:
            isi_file = fp.read()

        sha1 = hashlib.sha1(isi_file).hexdigest()
        req = urllib.request.Request(
            upload_info['uploadUrl'],
            data=isi_file,
            method='POST',
            headers={
                'Authorization': upload_info['authorizationToken'],
                'X-Bz-File-Name': urllib.parse.quote(nama),
                'Content-Type': 'image/png',
                'X-Bz-Content-Sha1': sha1
            }
        )
        with buka_url(req) as resp:
            if resp.status == 200:
                return jsonify({'status': 'ok', 'filename': nama})

        return jsonify({'status': 'error', 'message': f'Upload gagal untuk {nama}'}), 500
    except urllib.error.HTTPError as e:
        detail = e.read().decode('utf-8', errors='ignore')
        return jsonify({'status': 'error', 'message': f'Gagal di {tahap}: HTTP {e.code} {detail}'}), e.code
    except Exception as e:
        return jsonify({'status': 'error', 'message': f'Gagal di {tahap}: {e}'}), 500


@app.route('/hasil_foto/<filename>')
def tampil_foto(filename):
    return send_from_directory(folder_foto, filename)


if __name__ == '__main__':
    app.run(debug=False)
