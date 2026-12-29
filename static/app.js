const state = { cameraStream: null, captureTimer: null, captureLoop: null, selectedCategory: null, photos: [] };
const elements = {
    video: document.getElementById('preview-kamera'), canvas: document.getElementById('kanvas-foto'),
    captureButton: document.getElementById('btn-ambil'), stopButton: document.getElementById('btn-stop'),
    saveButton: document.getElementById('btn-simpan'), deleteButton: document.getElementById('btn-hapus'),
    categoryButtons: document.querySelectorAll('.category-button'), selectedCategoryText: document.getElementById('kategori-terpilih'),
    countdownOverlay: document.getElementById('overlay-hitung'), countdownNumber: document.getElementById('angka-hitung'),
    status: document.getElementById('status'), gallery: document.getElementById('galeri'), emptyMessage: document.getElementById('kosong'),
    photoCount: document.getElementById('jumlah-foto'), photoSize: document.getElementById('ukuran-foto'),
    safeCount: document.getElementById('jumlah-aman'), unsafeCount: document.getElementById('jumlah-tidak-aman'),
    progress: document.getElementById('b2-progress-wrap'), progressBar: document.getElementById('b2-progress-bar'), progressText: document.getElementById('b2-progress-text'),
};
function setStatus(message, color = 'text-slate-400') { elements.status.textContent = message; elements.status.className = `text-sm ${color} text-center`; }
function formatSize(bytes) { return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`; }
function selectCategory(category) {
    state.selectedCategory = category;
    const label = category === 'aman' ? 'Aman' : 'Tidak aman';
    const color = category === 'aman' ? 'text-emerald-400' : 'text-red-400';
    elements.categoryButtons.forEach((button) => {
        const active = button.dataset.recordingCategory === category;
        button.classList.toggle('ring-2', active); button.classList.toggle('ring-emerald-400', active && category === 'aman');
        button.classList.toggle('ring-red-400', active && category === 'tidak_aman');
    });
    elements.selectedCategoryText.textContent = `Kategori terpilih: ${label}`;
    elements.selectedCategoryText.className = `text-xs ${color} mt-2 text-center`;
}
function renderGallery() {
    elements.gallery.innerHTML = '';
    state.photos.slice().reverse().forEach((photo) => {
        const card = document.createElement('div'); card.className = 'bg-slate-900 rounded-xl overflow-hidden border border-slate-700';
        card.innerHTML = `<img src="${photo.data}" alt="${photo.filename}" class="w-full aspect-video object-cover"><div class="p-2 text-xs text-slate-300 truncate">${photo.filename}</div>`;
        elements.gallery.appendChild(card);
    });
    const total = state.photos.reduce((sum, photo) => sum + photo.data.length, 0);
    elements.photoCount.textContent = state.photos.length; elements.photoSize.textContent = formatSize(total);
    elements.safeCount.textContent = state.photos.filter((photo) => photo.kategori === 'aman').length;
    elements.unsafeCount.textContent = state.photos.filter((photo) => photo.kategori === 'tidak_aman').length;
    elements.emptyMessage.classList.toggle('hidden', state.photos.length > 0); elements.gallery.classList.toggle('hidden', state.photos.length === 0);
}
function capturePhoto() {
    if (!elements.video.videoWidth) return;
    const maxWidth = 640;
    const scale = Math.min(1, maxWidth / elements.video.videoWidth);
    elements.canvas.width = Math.round(elements.video.videoWidth * scale);
    elements.canvas.height = Math.round(elements.video.videoHeight * scale);
    elements.canvas.getContext('2d').drawImage(elements.video, 0, 0);
    state.photos.push({ filename: `gambar-${Date.now()}-${state.photos.length}.jpg`, kategori: state.selectedCategory, data: elements.canvas.toDataURL('image/jpeg', 0.72) });
    renderGallery();
}
function startCapture() {
    if (!state.selectedCategory) { setStatus('Pilih kategori Aman atau Tidak aman terlebih dahulu.', 'text-amber-400'); return; }
    let seconds = 5; elements.captureButton.disabled = true; elements.stopButton.classList.remove('hidden');
    elements.countdownOverlay.classList.remove('hidden'); elements.countdownNumber.textContent = seconds;
    state.captureTimer = setInterval(() => {
        seconds -= 1; elements.countdownNumber.textContent = seconds;
        if (seconds <= 0) { clearInterval(state.captureTimer); state.captureTimer = null; elements.countdownOverlay.classList.add('hidden'); capturePhoto(); state.captureLoop = setInterval(capturePhoto, 300); setStatus('Mengambil gambar terus-menerus...', 'text-emerald-400'); }
    }, 1000);
}
function stopCapture() {
    clearInterval(state.captureTimer); clearInterval(state.captureLoop); state.captureTimer = null; state.captureLoop = null;
    elements.countdownOverlay.classList.add('hidden'); elements.captureButton.disabled = false; elements.stopButton.classList.add('hidden'); setStatus('Pengambilan gambar dihentikan.');
}
async function saveDataset() {
    const photos = state.photos.filter((photo) => photo.kategori === state.selectedCategory);
    if (!photos.length) { setStatus('Belum ada foto pada kategori yang dipilih.', 'text-red-400'); return; }
    elements.progress.classList.remove('hidden');
    for (let index = 0; index < photos.length; index += 1) {
        const response = await fetch('/b2_upload_image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...photos[index], kategori: state.selectedCategory }) });
        if (!response.ok) { const data = await response.json(); setStatus(data.message || 'Upload ke Backblaze B2 gagal.', 'text-red-400'); return; }
        const percent = Math.round(((index + 1) / photos.length) * 100); elements.progressBar.style.width = `${percent}%`; elements.progressText.textContent = `${percent}% (${index + 1}/${photos.length})`;
    }
    setStatus('Semua foto berhasil disimpan ke Backblaze B2.', 'text-emerald-400');
}
async function initCamera() {
    try { state.cameraStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); elements.video.srcObject = state.cameraStream; }
    catch (error) { setStatus('Kamera tidak dapat diakses. Izinkan akses kamera di browser.', 'text-red-400'); }
}
elements.captureButton.addEventListener('click', startCapture); elements.stopButton.addEventListener('click', stopCapture); elements.saveButton.addEventListener('click', saveDataset);
elements.deleteButton.addEventListener('click', () => { stopCapture(); state.photos = []; renderGallery(); setStatus('Semua foto di browser berhasil dihapus.'); });
elements.categoryButtons.forEach((button) => button.addEventListener('click', () => selectCategory(button.dataset.recordingCategory)));
renderGallery(); initCamera();
