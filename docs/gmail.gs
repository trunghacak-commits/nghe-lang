// Dán toàn bộ vào script.google.com bằng Gmail của shop, rồi Deploy > New deployment > Web app
// (Execute as: Me, Who has access: Anyone). Địa chỉ nhận được là MAIL_URL trên Render. Không chia sẻ địa chỉ đó.
function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON)
}

function doGet() {
  return reply({ ok: true, left: MailApp.getRemainingDailyQuota() })
}

function doPost(e) {
  try {
    const mail = JSON.parse(e.postData.contents)
    if (!/^[^\s@,;]+@[^\s@,;]+$/.test(mail.to)) throw new Error('Invalid recipient')
    MailApp.sendEmail({ to: mail.to, subject: mail.subject, body: mail.text, htmlBody: mail.html, name: 'Nghề Làng' })
    return reply({ ok: true, left: MailApp.getRemainingDailyQuota() })
  } catch (error) {
    return reply({ ok: false, error: String(error) })
  }
}
