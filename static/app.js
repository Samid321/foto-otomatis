const state = {
    captureTimer: null,
    galleryTimer: null,
    selectedCategory: null,
};

const elements = {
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
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function photoUrl(photo) {
    return photo.url_kategori
        ? `/hasil_foto/${photo.url_kategori}/${photo.filename}`
        : `/hasil_foto/${photo.filename}`;
}

function photoLabel(category) {
    if (category === 'aman') return ['Aman', 'text-emerald-400'];
    if (category === 'tidak_aman') return ['Tidak aman', 'text-red-400'];
    return ['Belum dikategorikan', 'text-amber-400'];
}

function renderPhoto(photo) {
    const cardId = `foto-${photo.filename}`;
    let card = document.getElementById(cardId);

    if (!card) {
        card = document.createElement('div');
        card.id = cardId;
        card.className = 'bg-slate-900 rounded-xl overflow-hidden border border-slate-700';
        elements.gallery.prepend(card);
    }

    const [label, labelColor] = photoLabel(photo.kategori);
    card.innerHTML = `
        <img src="${photoUrl(photo)}" alt="${photo.filename}" class="w-full aspect-video object-cover">
        <div class="p-2">
            <div class="text-xs text-slate-300 truncate mb-2">${photo.filename}</div>
            <div class="text-[11px] text-center mt-1 ${labelColor}">${label}</div>
        </div>
    `;
}

async function loadGallery() {
    const response = await fetch('/daftar_foto');
    const data = await response.json();

    elements.photoCount.textContent = data.foto.length;
    elements.photoSize.textContent = formatSize(data.total_bytes || 0);
    elements.safeCount.textContent = data.jumlah_aman || 0;
    elements.unsafeCount.textContent = data.jumlah_tidak_aman || 0;

    elements.emptyMessage.classList.toggle('hidden', data.foto.length > 0);
    elements.gallery.classList.toggle('hidden', data.foto.length === 0);

    data.foto.forEach(renderPhoto);

    if (data.penuh && state.galleryTimer) {
        await stopCapture();
        setStatus('Batas penyimpanan 500 MB tercapai.', 'text-amber-400');
    }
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

function startCapture() {
    if (!state.selectedCategory) {
        setStatus('Pilih kategori Aman atau Tidak aman terlebih dahulu.', 'text-amber-400');
        return;
    }

    let seconds = 5;
    elements.captureButton.disabled = true;
    elements.stopButton.classList.remove('hidden');
    elements.countdownOverlay.classList.remove('hidden');
    elements.countdownNumber.textContent = seconds;
    setStatus(`Bersiap... ${seconds}`);

    state.captureTimer = setInterval(async () => {
        seconds -= 1;
        elements.countdownNumber.textContent = seconds;
        setStatus(`Bersiap... ${seconds}`);

        if (seconds <= 0) {
            clearInterval(state.captureTimer);
            state.captureTimer = null;
            elements.countdownOverlay.classList.add('hidden');

            const response = await fetch('/mulai', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kategori: state.selectedCategory }),
            });
            if (!response.ok) {
                const data = await response.json();
                elements.captureButton.disabled = false;
                elements.stopButton.classList.add('hidden');
                setStatus(data.message || 'Gagal memulai rekaman.', 'text-red-400');
                return;
            }
            setStatus('Mengambil gambar terus-menerus...', 'text-emerald-400');
            await loadGallery();
            state.galleryTimer = setInterval(loadGallery, 500);
        }
    }, 1000);
}

async function stopCapture() {
    if (state.captureTimer) {
        clearInterval(state.captureTimer);
        state.captureTimer = null;
    }
    if (state.galleryTimer) {
        clearInterval(state.galleryTimer);
        state.galleryTimer = null;
    }

    await fetch('/berhenti', { method: 'POST' });
    elements.countdownOverlay.classList.add('hidden');
    elements.captureButton.disabled = false;
    elements.stopButton.classList.add('hidden');
    setStatus('Pengambilan gambar dihentikan.');
    await loadGallery();
}

async function deletePhotos() {
    await stopCapture();
    await fetch('/hapus', { method: 'POST' });
    elements.gallery.innerHTML = '';
    elements.photoCount.textContent = '0';
    elements.photoSize.textContent = '0.0 KB';
    elements.safeCount.textContent = '0';
    elements.unsafeCount.textContent = '0';
    elements.gallery.classList.add('hidden');
    elements.emptyMessage.classList.remove('hidden');
    setStatus('Semua foto berhasil dihapus.');
}

async function saveDataset() {
    try {
        if (!state.selectedCategory) {
            setStatus('Pilih kategori Aman atau Tidak aman terlebih dahulu.', 'text-amber-400');
            return;
        }

        const listResponse = await fetch('/daftar_foto');
        const listData = await listResponse.json();

        const categoryPhotos = listData.foto.filter(
            (photo) => photo.kategori === state.selectedCategory,
        );

        if (!categoryPhotos.length) {
            const label = state.selectedCategory === 'aman' ? 'Aman' : 'Tidak aman';
            setStatus(`Belum ada foto di kategori ${label}.`, 'text-red-400');
            return;
        }

        elements.progress.classList.remove('hidden');
        elements.progressBar.style.width = '0%';
        elements.progressText.textContent = 'Membuat 1 arsip TAR...';
        const label = state.selectedCategory === 'aman' ? 'Aman' : 'Tidak aman';
        setStatus(`Membuat arsip dataset ${label}...`, 'text-amber-400');

        const response = await fetch('/b2_upload_dataset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kategori: state.selectedCategory }),
        });
        const data = await response.json();

        if (!response.ok) {
            setStatus(data.message || 'Gagal mengunggah dataset ke Backblaze B2.', 'text-red-400');
            return;
        }

        elements.progressBar.style.width = '100%';
        elements.progressText.textContent = '100% (1/1 arsip)';
        setStatus(`${label} berhasil diarsipkan dan disimpan ke Backblaze B2.`, 'text-emerald-400');
    } catch (error) {
        setStatus('Koneksi gagal saat mengunggah ke Backblaze B2.', 'text-red-400');
    }
}

elements.captureButton.addEventListener('click', startCapture);
elements.stopButton.addEventListener('click', stopCapture);
elements.saveButton.addEventListener('click', saveDataset);
elements.deleteButton.addEventListener('click', deletePhotos);
elements.categoryButtons.forEach((button) => {
    button.addEventListener('click', () => {
        selectCategory(button.dataset.recordingCategory);
    });
});

loadGallery();
