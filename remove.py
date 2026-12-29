import os

angka=0
while True:
    location=f'./hasil_foto/gambar{angka}.png'
    if os.path.exists(location):
        print('data di hapus')
        os.remove(location)
    else:
        print('tidak ada data')
        angka+=1
        print(location)