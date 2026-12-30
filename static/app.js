const TARGET_FPS = 30;
const CAPTURE_INTERVAL_MS = Math.round(1000 / TARGET_FPS); // ~33 ms

const state = {
    cameraStream: null,
    captureTimer: null,
    captureLoop: null,
    capturing: false,
    selectedCategory: null,
    photos: [],
};

const elements = {
    video: document.getElementById('preview-kamera'),
    canvas: document.getElementById('kanvas-foto'),
    captureButton: document.getElementById('btn-ambil'),
    stopButton: document.getElementById('btn-stop'),
    saveButton: document.getElementById('btn-simpan'),
    deleteButton: document.getElementById('btn-hapus'),
    categoryButtons: document.querySelectorAll('.category-button'),
    selectedCategoryText: document.getElementById('kategori-terpilih'),
    countdownOverlay: document.getElementById('overlay-hitung'),
    countdownNumber: document.getElementById('angka-hitung'),
    status: document.getElementById('status'),
    gallery: document.getElementById('galeri'),
    emptyMessage: document.getElementById('kosong'),
    photoCount: document.getElementById('jumlah-foto'),
    photoSize: document.getElementById('ukuran-foto'),
    safeCount: document.getElementById('jumlah-aman'),
    unsafeCount: document.getElementById('jumlah-tidak-aman'),
    progress: document.getElementById('b2-progress-wrap'),
    progressBar: document.getElementById('b2-progress-bar'),
    progressText: document.getElementById('b2-progress-text'),
};

function setStatus(message, color = 'text-slate-400') {
    elements.status.textContent = message;
    elements.status.className = `text-sm ${color} text-center`;
}

function formatSize(bytes) {
    return bytes < 1024 * 1024
        ? `${(bytes / 1024).toFixed(1)} KB`
        : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function selectCategory(category) {
    state.selectedCategory = category;
    const label = category === 'aman' ? 'Aman' : 'Tidak aman';
    const color = category === 'aman' ? 'text-emerald-400' : 'text-red-400';
    elements.categoryButtons.forEach((button) => {
        const active = button.dataset.recordingCategory === category;
        button.classList.toggle('ring-2', active);
        button.classList.toggle('ring-emerald-400', active && category === 'aman');
        button.classList.toggle('ring-red-400', active && category === 'tidak_aman');
    });
    elements.selectedCategoryText.textContent = `Kategori terpilih: ${label}`;
    elements.selectedCategoryText.className = `text-xs ${color} mt-2 text-center`;
}

function updateCounts() {
    const total = state.photos.reduce((sum, photo) => sum + photo.data.length, 0);
    elements.photoCount.textContent = state.photos.length;
    elements.photoSize.textContent = formatSize(total);
    elements.safeCount.textContent = state.photos.filter((photo) => photo.kategori === 'aman').length;
    elements.unsafeCount.textContent = state.photos.filter((photo) => photo.kategori === 'tidak_aman').length;
    elements.emptyMessage.classList.toggle('hidden', state.photos.length > 0);
    elements.gallery.classList.toggle('hidden', state.photos.length === 0);
}

const MAX_GALLERY_ITEMS = 60;
const MAX_VERCEL_BYTES = 3.5 * 1024 * 1024; // Batas aman upload via serverless Vercel (4.5 MB)

function createPhotoCard(photo) {
    const card = document.createElement('div');
    card.className = 'bg-slate-900 rounded-xl overflow-hidden border border-slate-700';
    card.innerHTML = `<img src="${photo.data}" alt="${photo.filename}" loading="lazy" class="w-full aspect-video object-cover"><div class="p-2 text-xs text-slate-300 truncate">${photo.filename}</div>`;
    return card;
}

function renderGallery() {
    const latest = state.photos.slice(-MAX_GALLERY_ITEMS).reverse();
    elements.gallery.innerHTML = '';
    latest.forEach((photo) => {
        elements.gallery.appendChild(createPhotoCard(photo));
    });
    updateCounts();
}

function capturePhoto() {
    if (!elements.video.videoWidth) return;
    const maxWidth = 640;
    const scale = Math.min(1, maxWidth / elements.video.videoWidth);
    const targetWidth = Math.round(elements.video.videoWidth * scale);
    const targetHeight = Math.round(elements.video.videoHeight * scale);

    if (elements.canvas.width !== targetWidth || elements.canvas.height !== targetHeight) {
        elements.canvas.width = targetWidth;
        elements.canvas.height = targetHeight;
    }

    const ctx = elements.canvas.getContext('2d');
    ctx.drawImage(elements.video, 0, 0, targetWidth, targetHeight);
    const photo = {
        filename: `gambar-${Date.now()}-${state.photos.length}.jpg`,
        kategori: state.selectedCategory,
        data: elements.canvas.toDataURL('image/jpeg', 0.72),
    };
    state.photos.push(photo);
    updateCounts();

    elements.gallery.prepend(createPhotoCard(photo));
    while (elements.gallery.children.length > MAX_GALLERY_ITEMS) {
        elements.gallery.lastElementChild.remove();
    }
}

function captureLoopStep() {
    if (!state.capturing) return;
    const started = performance.now();
    capturePhoto();
    const elapsed = performance.now() - started;
    const delay = Math.max(0, CAPTURE_INTERVAL_MS - elapsed);
    state.captureLoop = setTimeout(captureLoopStep, delay);
}

function startCapture() {
    if (!state.selectedCategory) {
        setStatus('Pilih kategori Aman atau Tidak aman terlebih dahulu.', 'text-amber-400');
        return;
    }
    if (state.capturing) return;
    state.capturing = true;
    let seconds = 5;
    elements.captureButton.disabled = true;
    elements.stopButton.classList.remove('hidden');
    elements.countdownOverlay.classList.remove('hidden');
    elements.countdownNumber.textContent = seconds;
    state.captureTimer = setInterval(() => {
        seconds -= 1;
        elements.countdownNumber.textContent = seconds;
        if (seconds <= 0) {
            clearInterval(state.captureTimer);
            state.captureTimer = null;
            elements.countdownOverlay.classList.add('hidden');
            captureLoopStep();
            setStatus(`Mengambil gambar terus-menerus (~${TARGET_FPS} fps)...`, 'text-emerald-400');
        }
    }, 1000);
}

function stopCapture() {
    state.capturing = false;
    clearInterval(state.captureTimer);
    clearTimeout(state.captureLoop);
    state.captureTimer = null;
    state.captureLoop = null;
    elements.countdownOverlay.classList.add('hidden');
    elements.captureButton.disabled = false;
    elements.stopButton.classList.add('hidden');
    renderGallery();
    setStatus('Pengambilan gambar dihentikan.');
}

function base64KeBytes(dataUrl) {
    const base64 = dataUrl.split(',', 1)[1];
    const biner = atob(base64);
    const bytes = new Uint8Array(biner.length);
    for (let i = 0; i < biner.length; i++) {
        bytes[i] = biner.charCodeAt(i);
    }
    return bytes;
}

function tulisString(buf, offset, str) {
    for (let i = 0; i < str.length; i++) {
        buf[offset + i] = str.charCodeAt(i) & 0xff;
    }
}

function buatTar(photos) {
    const encoder = new TextEncoder();
    const parts = [];

    for (const photo of photos) {
        if (!photo.data || !photo.data.includes(',')) continue;
        const isi = base64KeBytes(photo.data);
        const namaPath = `${photo.kategori}/${photo.filename}`.slice(0, 99);
        const header = new Uint8Array(512);

        const namaBytes = encoder.encode(namaPath);
        header.set(namaBytes.slice(0, 99), 0);
        tulisString(header, 100, '0000644\0');
        tulisString(header, 108, '0000000\0');
        tulisString(header, 116, '0000000\0');
        tulisString(header, 124, isi.length.toString(8).padStart(11, '0') + '\0');
        tulisString(header, 136, Math.floor(Date.now() / 1000).toString(8).padStart(11, '0') + '\0');
        tulisString(header, 148, '        ');
        tulisString(header, 156, '0');
        tulisString(header, 257, 'ustar\0');
        tulisString(header, 263, '00');

        let checksum = 0;
        for (let i = 0; i < 512; i++) checksum += header[i];
        tulisString(header, 148, checksum.toString(8).padStart(6, '0') + '\0 ');

        parts.push(header, isi);
        const sisa = isi.length % 512;
        if (sisa !== 0) {
            parts.push(new Uint8Array(512 - sisa));
        }
    }

    parts.push(new Uint8Array(1024));
    return new Blob(parts, { type: 'application/x-tar' });
}

async function hitungSha1(buffer) {
    const hashBuffer = await crypto.subtle.digest('SHA-1', buffer);
    return Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

function kirimDenganProgress(url, body, headers = {}) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url, true);
        Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));

        xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) {
                const percent = Math.min(99, Math.round((e.loaded / e.total) * 100));
                elements.progressBar.style.width = `${percent}%`;
                elements.progressText.textContent = `${percent}% (${formatSize(e.loaded)} / ${formatSize(e.total)})`;
            }
        };

        xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
                resolve(xhr.responseText);
            } else {
                let msg = `Upload gagal (HTTP ${xhr.status})`;
                try {
                    const err = JSON.parse(xhr.responseText);
                    if (err.message) msg = err.message;
                } catch {}
                reject(new Error(msg));
            }
        };

        xhr.onerror = () => reject(new Error('Koneksi terputus atau diblokir CORS bucket Backblaze B2.'));
        xhr.send(body);
    });
}

async function saveDataset() {
    if (state.capturing) {
        stopCapture();
    }
    if (!state.photos.length) {
        setStatus('Belum ada foto yang diambil.', 'text-red-400');
        return;
    }

    const sekarang = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const namaArsip = `dataset_${sekarang}.tar`;
    const tarBlob = buatTar(state.photos);

    elements.saveButton.disabled = true;
    elements.progress.classList.remove('hidden');
    elements.progressBar.style.width = '0%';
    elements.progressText.textContent = `0% (0 KB / ${formatSize(tarBlob.size)})`;
    setStatus(`Mengarsipkan ${state.photos.length} foto menjadi 1 file ${namaArsip}...`, 'text-amber-400');

    try {
        if (tarBlob.size <= MAX_VERCEL_BYTES) {
            const form = new FormData();
            form.append('file', tarBlob, namaArsip);
            await kirimDenganProgress('/b2_upload_tar', form);
        } else {
            const prepRes = await fetch('/b2_get_upload', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ filename: namaArsip }),
            });
            const prepText = await prepRes.text();
            let prepData = {};
            try {
                prepData = JSON.parse(prepText);
            } catch {
                throw new Error(`Server error (HTTP ${prepRes.status})`);
            }
            if (!prepRes.ok) {
                throw new Error(prepData.message || `Gagal menyiapkan upload (HTTP ${prepRes.status}).`);
            }

            const buffer = await tarBlob.arrayBuffer();
            const sha1 = await hitungSha1(buffer);
            await kirimDenganProgress(prepData.uploadUrl, buffer, {
                'Authorization': prepData.authorizationToken,
                'X-Bz-File-Name': encodeURIComponent(prepData.fileName),
                'Content-Type': 'application/x-tar',
                'X-Bz-Content-Sha1': sha1,
            });
        }

        elements.progressBar.style.width = '100%';
        elements.progressText.textContent = `100% (${formatSize(tarBlob.size)})`;
        setStatus(
            `Berhasil! ${state.photos.length} foto tersimpan dalam 1 file ${namaArsip} di Backblaze B2.`,
            'text-emerald-400'
        );
    } catch (error) {
        setStatus(error.message, 'text-red-400');
    } finally {
        elements.saveButton.disabled = false;
    }
}

async function initCamera() {
    try {
        state.cameraStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        elements.video.srcObject = state.cameraStream;
    } catch (error) {
        setStatus('Kamera tidak dapat diakses. Izinkan akses kamera di browser.', 'text-red-400');
    }
}

elements.captureButton.addEventListener('click', startCapture);
elements.stopButton.addEventListener('click', stopCapture);
elements.saveButton.addEventListener('click', saveDataset);
elements.deleteButton.addEventListener('click', () => {
    stopCapture();
    state.photos = [];
    renderGallery();
    setStatus('Semua foto di browser berhasil dihapus.');
});
elements.categoryButtons.forEach((button) =>
    button.addEventListener('click', () => selectCategory(button.dataset.recordingCategory))
);

renderGallery();
initCamera();