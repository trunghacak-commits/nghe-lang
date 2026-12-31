# Nghề Làng: Crypto Payment Gateway with a Dynamic HD Wallet

Nhóm 2, đề tài 1. Cửa hàng đồ thủ công mỹ nghệ Việt Nam niêm yết giá USD, nhận ETH, mỗi đơn một địa chỉ sinh theo BIP32/39/44 tại `m/44'/60'/0'/0/index`. Đơn chỉ hoàn tất khi giao dịch có đủ 40 block xác nhận.

Mạng Ethereum là Hardhat (chainId 31337) chạy ngay trong máy chủ, tạo 1 block mỗi giây. Đừng gửi ETH từ mạng Ethereum thật vào các địa chỉ này.

## Chạy trên máy

Cần Node.js từ 22.13 đến 24. Trên Windows bấm đúp `start-demo.bat`: lần đầu nó cài thư viện, tạo ví, tạo `.env` rồi mở web. Các bước tương ứng khi gõ lệnh:

```bash
npm ci --include=dev
npm run setup    # tạo ví ở signer/wallet.env, chép xpub sang .env
npm run build
npm start        # http://localhost:3000
npm run refund   # ví ký hoàn tiền, chạy ở cửa sổ khác
npm test         # chạy hệ thống thật với mọi tình huống thanh toán
```

Khách tự đăng ký. Chủ shop vào `/merchant` bằng `MERCHANT_EMAIL` và `MERCHANT_PASSWORD` ghi trong `.env`.

## Ví ký hoàn tiền

Máy chủ chỉ giữ `MERCHANT_XPUB`: sinh được mọi địa chỉ nhận tiền nhưng không ký được. Cụm từ khôi phục nằm ở `signer/wallet.env`, chỉ chương trình trong `signer/` đọc.

1. Ở trang khoản ngoại lệ, sau khi bấm **Mark as verified**, chép dòng **Refund request**.
2. Mở `refund.bat` (hoặc `npm run refund`), dán dòng đó. Ví tự sinh lại địa chỉ từ index, đọc số dư, hiện số tiền và địa chỉ nhận.
3. Gõ `YES` để ký và gửi, rồi dán mã giao dịch vào web. Máy chủ kiểm tra trên chuỗi rồi mới ghi nhận.

Ví từ chối khi sai mạng, địa chỉ không thuộc ví, thiếu số dư, hoặc khoản đã được gửi trước đó. Ký cho bản trên Render: `refund.bat https://<tên>.onrender.com/rpc`.

## Tồn kho và sản phẩm

Trang **Products** của chủ shop thêm, sửa, ẩn sản phẩm và đặt số lượng. Hàng được giữ khi tạo đơn, nhả khi hết hạn, trả thiếu hoặc trả muộn, trừ hẳn khi đơn hoàn tất. Muốn nhận đơn trả muộn thì phải còn hàng.

## Giao hàng

Đơn COMPLETED bắt đầu ở bước PACKING. Ở trang chi tiết đơn, chủ shop nhập đơn vị giao và mã vận đơn (SHIPPED), rồi bấm đã giao (DELIVERED). Khách thấy ngay ở trang đơn hàng và qua bot. Ba bước này nằm ở cột `delivery_status`, tách khỏi 12 trạng thái thanh toán, nên không làm đổi doanh thu, tồn kho hay khoản hoàn.

## Kịch bản trình diễn

Giao diện viết bằng tiếng Anh như hình W0 đến W9 trong báo cáo. Trang **Simulator** (`/merchant/simulator`, chỉ chủ shop thấy) đóng vai ví của khách và mạng lưới. Mở trang của khách ở một thẻ và Simulator ở thẻ khác: hai phiên đăng nhập không ảnh hưởng nhau.

| Tình huống | Cách làm | Kết quả |
|---|---|---|
| Trả đủ | Pay exact amount | CONFIRMING, rồi COMPLETED sau khoảng 40 đến 60 giây |
| Trả thiếu | Pay 40% less | UNDERPAID: khách xác nhận địa chỉ, người bán xác minh, ký và ghi nhận hoàn |
| Trả dư | Pay 25% more | OVERPAID: đơn vẫn hoàn tất, phần dư thành khoản chờ hoàn |
| Trả muộn | Skip past the deadline, rồi Pay exact amount | LATE_REVIEW: người bán ghi lựa chọn của khách ở Exception cases |
| Reorg | Khi đang CONFIRMING, bấm một nút Reorg | Đếm lại từ đầu, hoặc NEEDS_REVIEW nếu mất giao dịch |
| Tiền qua hợp đồng | Chọn Exchange wallet, đánh dấu Exchange sends through a contract | NEEDS_REVIEW nhờ so số dư |

### Dùng MetaMask

Bấm **Pay with MetaMask**, trang tự thêm mạng Hardhat Local và cho nạp 5 ETH của mạng này. Mỗi lần máy chủ khởi động lại, chuỗi được tạo mới: nếu MetaMask báo sai nonce, vào Settings, Advanced, Clear activity tab data.

## Email

Thư gửi từ Gmail của shop qua Google Apps Script, vì Render gói miễn phí chặn cổng SMTP. Gmail thường gửi được tới 100 người nhận mỗi ngày.

1. Đăng nhập Gmail của shop, mở `script.google.com`, tạo New project, dán toàn bộ `docs/gmail.gs`.
2. Deploy, New deployment, chọn Web app, Execute as: Me, Who has access: Anyone. Cấp quyền gửi thư.
3. Điền địa chỉ `https://script.google.com/macros/s/…/exec` vào biến `MAIL_URL` trên Render. Ai có địa chỉ này đều gửi thư được bằng Gmail đó, nên không đưa vào mã nguồn.

Có `MAIL_URL` thì đăng ký phải nhập mã 6 số gửi qua email, có "Forgot password?", và các thư về đơn được gửi thật, lỗi thì thử lại tối đa 5 lần. Chưa có thì đăng ký không cần mã và thư chỉ hiện ở trang Emails.

## Lưu lâu dài bằng Supabase

Chuỗi Hardhat và đơn đang chạy nằm trong bộ nhớ. Supabase giữ thêm tài khoản khách (mật khẩu đã băm) và bản tóm tắt của mọi đơn, nên sau khi máy chủ khởi động lại khách vẫn đăng nhập được, và đơn cũ hiện ở mục **Earlier orders**. Đơn cũ chỉ xem được, vì chuỗi của chúng không còn.

1. Tạo dự án Supabase miễn phí, chạy `supabase/schema.sql` trong SQL Editor.
2. Điền `SUPABASE_URL` và `SUPABASE_SECRET_KEY` (khóa `sb_secret_…` trong Settings, API Keys) trên Render. Khóa này đọc được mọi dữ liệu, nên không đưa vào mã nguồn hay trình duyệt.

Chưa có hai biến này thì web chạy như cũ. Dự án miễn phí bị tạm dừng sau khoảng một tuần không ai dùng: mở lại trên trang Supabase rồi khởi động lại máy chủ.

## Bot Telegram

Một bot làm hai việc:

- **Hỗ trợ khách:** menu và câu lệnh (`/orders`, `/pay`, `/confirming`, `/less`, `/more`, `/late`, `/refund`, `/safety`, `/human`, `/language`), tiếng Anh và tiếng Việt. Nút nhắn người thật (`TELEGRAM_URL`) chỉ hiện khi khách bấm "chưa giải quyết được", hoặc khi đơn trả muộn, cần đối soát hay đang chờ xác minh địa chỉ hoàn.
- **Báo tin cho chủ shop** (`TELEGRAM_CHAT_ID`): đơn đã thanh toán, khoản cần xử lý, lựa chọn của khách trả muộn.

Khách xem được đơn khi mở bot bằng nút **Get help on Telegram** trên web: liên kết có chữ ký của máy chủ và hết hạn sau một giờ. Gõ mã đơn mà chưa mở qua liên kết thì bot không trả thông tin. Bot chỉ đọc, không đổi được trạng thái đơn.

Cài đặt: tạo bot bằng `@BotFather`, điền `TELEGRAM_BOT_TOKEN` trên Render, bấm Start để bot trả lời chat id, rồi điền `TELEGRAM_CHAT_ID`. Token chỉ để trên Render, không đưa vào mã nguồn. Trên Render bot dùng webhook nên tin nhắn đánh thức được máy chủ đang ngủ; chạy trên máy thì bot tự hỏi Telegram.

## Cấu trúc

| Tệp | Việc |
|---|---|
| `server/chain.js` | Mạng Hardhat, đào block, giả lập reorg bằng `evm_snapshot` và `evm_revert` |
| `server/hd.js` | Sinh địa chỉ từ xpub |
| `server/counter.js` | Nhớ index và số đơn qua các lần khởi động, để không cấp lại địa chỉ cũ |
| `signer/` | Ví ký hoàn tiền, chương trình riêng; máy chủ không nạp |
| `tools/setup.js` | Tạo ví và `.env` ở lần chạy đầu |
| `server/watcher.js` | Payment Watcher: reorg, quét block, xác nhận, hết hạn, so số dư |
| `server/orders.js` | Quy tắc đơn hàng, tồn kho, đối soát, hoàn tiền, năm ô tiền |
| `server/db.js` | 10 bảng SQLite theo chương 7 của báo cáo |
| `server/archive.js`, `supabase/schema.sql` | Lưu tài khoản và đơn cũ lên Supabase |
| `server/rate.js`, `server/telegram.js` | Tỷ giá ETH từ các nguồn công khai, bot báo tin |
| `server/mailer.js`, `server/emails.js`, `docs/gmail.gs` | Hàng đợi gửi email, nội dung thư, script chạy trên Gmail của shop |
| `server/support.js` | Nội dung và luồng của bot hỗ trợ khách |
| `server/app.js` | API, trang Simulator, cổng RPC cho MetaMask |
| `client/` | Giao diện React, màn hình W0 đến W9; nguồn ảnh ở `docs/photos.md` |

## Biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `REQUIRED_CONFIRMATIONS` | 40 | Số block xác nhận |
| `MERCHANT_XPUB` | bắt buộc | xpub cấp tài khoản `m/44'/60'/0'`. Thiếu hoặc sai thì máy chủ dừng |
| `PAYMENT_WINDOW_SECONDS` | 900 | Cửa sổ thanh toán, tính bằng giây |
| `WATCHER_INTERVAL_MS` | 10000 | Chu kỳ quét |
| `ORDERS_PER_MINUTE` | 20 | Số đơn tối đa mỗi phút từ một địa chỉ IP |
| `BLOCK_TIME_MS` | 1000 | Thời gian tạo block |
| `FALLBACK_RATE_USD_CENTS` | 350000 | Tỷ giá dự phòng khi cả Coinbase, Kraken và CoinGecko đều lỗi |
| `TELEGRAM_URL` | trống | Telegram của người thật, dạng `https://t.me/ten` |
| `TELEGRAM_BOT_TOKEN` | trống | Token của bot báo tin cho chủ shop |
| `TELEGRAM_CHAT_ID` | trống | Nơi bot gửi tin. Nhắn bot một câu khi chưa có biến này, bot trả lời số cần điền |
| `MERCHANT_EMAIL`, `MERCHANT_PASSWORD` | `owner@moclam.local`, sinh ngẫu nhiên | Đăng nhập trang chủ shop |
| `BUYER_EMAIL`, `BUYER_PASSWORD` | trống | Tạo sẵn một tài khoản khách mỗi lần khởi động |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | trống | Kho lưu lâu dài |
| `MAIL_URL` | trống | Địa chỉ Apps Script gửi email |

## Giới hạn

- Chuỗi và đơn đang chạy nằm trong bộ nhớ, mất khi máy chủ khởi động lại; chưa nối Supabase thì tài khoản cũng mất. Gói miễn phí của Render ngủ sau 15 phút không có ai truy cập.
- Khi demo, ví ký và máy chủ là hai chương trình riêng nhưng cùng một laptop. Khi nhận tiền thật, ví ký phải nằm ở thiết bị riêng.
- Biết xpub và một khóa riêng của một địa chỉ đơn thì tính ngược ra được khóa cha. Không bao giờ xuất khóa riêng của từng địa chỉ.
- Sản phẩm và tồn kho trở về ban đầu khi máy chủ khởi động lại, giống các đơn hàng.
