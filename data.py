import cv2
import sys
tangkap=0
s = 0
if len(sys.argv) > 1:
    s = sys.argv[1]

source = cv2.VideoCapture(s)
print(s)
win_name = 'Camera Preview'
cv2.namedWindow(win_name, cv2.WINDOW_NORMAL)
while True:
    kunci=cv2.waitKey(1) # Escape
    has_frame, frame = source.read()
    if kunci == 27:
        break
   
    cv2.imshow(win_name, frame)


source.release()
cv2.destroyWindow(win_name)