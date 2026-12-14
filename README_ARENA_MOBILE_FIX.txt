COUPLE STUDY HUB - ARENA MOBILE FIX

Nguon: CaHeoooiumieu-main(2).zip

Loi da sua:
1. Tren mobile, CSS chi hien phan tu con truc tiep #arena-screen-root. Hai hop thoai Xem bo de va Chon che do truoc day duoc chen thanh phan tu ngang cap, nen bi CSS an mat.
2. Cac man hinh ket noi phong, phong cho, dang choi, ket thuc va loi truoc day ghi de #app-main ma khong giu id arena-screen-root. Mobile router nhin thay mat marker va khoi tao lai Arena, lam mat trang thai tao phong/solo.

Thay doi:
- js/arena.js: chuyen modal vao trong #arena-screen-root; dung renderArenaScreen() de giu route marker trong tat ca trang thai Arena; giu event delegation tren #app-main.
- sw.js: tang CACHE_NAME len v7 de thiet bi nhan JavaScript moi.

Kiem thu:
- JavaScript module syntax check: PASS.
- Chromium mobile viewport 390x844 voi Firestore mock: PASS
  + Xem bo de va dong modal.
  + Mo hop chon che do, tao phong, hien thi phong cho.
  + Mo Solo, hien cau hoi, tra loi va hien dap an.
  + Sau mot lan goi mo phong render router, marker #arena-screen-root van con va man hinh khong bi khoi tao lai.
- Chua the xac nhan Firestore production rules / mang thuc tren tai khoan va thiet bi cua ban trong moi truong nay.

Cach cap nhat:
- Ban Patch: ghi de js/arena.js va sw.js vao dung thu muc du an.
- Ban Full: giai nen va deploy lai toan bo du an.
- Mo lai web/PWA; cache v7 se duoc tao moi. Neu icon/cache van cu, dong app hoan toan roi mo lai.
