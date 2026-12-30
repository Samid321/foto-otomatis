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
const MAX_BATCH_BYTES = 2 * 1024 * 1024; // 2 MB agar aman di bawah limit 4.5 MB Vercel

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

function createBatches(photos) {
    const batches = [];
    let current = [];
    let currentBytes = 0;

    for (const photo of photos) {
        const size = photo.data.length + photo.filename.length + 64;
        if (current.length > 0 && currentBytes + size > MAX_BATCH_BYTES) {
            batches.push(current);
            current = [];
            currentBytes = 0;
        }
        current.push(photo);
        currentBytes += size;
    }
    if (current.length > 0) {
        batches.push(current);
    }
    return batches;
}

async function saveDataset() {
    if (!state.photos.length) {
        setStatus('Belum ada foto yang diambil.', 'text-red-400');
        return;
    }

    const batches = createBatches(state.photos);
    let uploadedPhotos = 0;
    let totalArchives = 0;

    elements.saveButton.disabled = true;
    elements.progress.classList.remove('hidden');
    elements.progressBar.style.width = '0%';
    elements.progressText.textContent = `0% (0/${state.photos.length})`;
    setStatus(`Mengarsipkan & mengunggah dalam ${batches.length} paket...`, 'text-amber-400');

    try {
        for (const batch of batches) {
            const response = await fetch('/b2_upload_image', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ photos: batch }),
            });

            if (!response.ok) {
                const rawText = await response.text();
                let msg = `Upload gagal (HTTP ${response.status})`;
                try {
                    const errJson = JSON.parse(rawText);
                    if (errJson.message) msg = errJson.message;
                } catch {
                    if (rawText) msg = `${msg}: ${rawText.slice(0, 120)}`;
                }
                setStatus(msg, 'text-red-400');
                return;
            }

            const result = await response.json();
            totalArchives += (result.results || []).length;
            uploadedPhotos += batch.length;
            const percent = Math.round((uploadedPhotos / state.photos.length) * 100);
            elements.progressBar.style.width = `${percent}%`;
            elements.progressText.textContent = `${percent}% (${uploadedPhotos}/${state.photos.length})`;
        }

        setStatus(
            `Semua ${uploadedPhotos} foto berhasil diarsipkan dan disimpan ke Backblaze B2 (${totalArchives} arsip .tar).`,
            'text-emerald-400'
        );
    } catch (error) {
        setStatus(`Koneksi gagal saat upload: ${error.message}`, 'text-red-400');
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