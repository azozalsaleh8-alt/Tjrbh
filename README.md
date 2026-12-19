# Rush Welcome V1.0

مشروع مستقل للترحيب فقط، لا يستبدل مشروع Tjrbh القديم.

## النشر عبر GitHub + Cloudflare
1. أنشئ مستودعًا جديدًا باسم rush-welcome (يفضل خاصًا)، وارفع الملفات worker.js وpackage.json وwrangler.jsonc ومجلد public/ الذي يحتوي frame.png في الجذر. ملفات BDFD نصوص تنسخ إلى التطبيق ولا تحتاج نشرها.
2. Cloudflare Dashboard > Workers & Pages > Create > Import a Git repository. اختر المستودع الجديد. Build command: npm install (أو الإعداد التلقائي). Deploy command: npx wrangler deploy. اسم Worker: rush-welcome.
3. بعد النشر انسخ عنوان Worker الفعلي كما يظهر في لوحة Cloudflare. لا تستخدم YOUR-WORKER حرفيًا.
4. افتح /health ثم /welcome.png للتحقق. الصورة دون باراميتر تعرض أفتارًا تجريبيًا. لتمرير أفتار Discord: /welcome.png?avatar=https%3A%2F%2Fcdn.discordapp.com%2Fembed%2Favatars%2F0.png
5. بديل الكمبيوتر: npm install ثم npx wrangler login ثم npm run deploy.

## BDFD
لغة BDScript 2. استخدم Trigger: $onJoined[CHANNEL_ID] مع ID روم الترحيب الحقيقي. لا تنشئ أكثر من callback واحد من هذا النوع. فعّل Server Members Intent في Discord Developer Portal وفي BDFD. أعط البوت View Channel وSend Messages وAttach Files وEmbed Links.
انسخ BDFD-welcome.txt، واستبدل https://YOUR-WORKER.workers.dev برابط Worker الفعلي. By: Unknown افتراضيًا.
إذا لم يدعم إصدار BDFD لديك $addAttachment، استبدل السطر الأخير بـ:
$image[https://YOUR-WORKER.workers.dev/welcome.png?avatar=$url[encode;$userAvatar[$authorID]]]
هذا البديل يضع الصورة داخل Embed وليس مرفقًا عاديًا.

## تتبع الدعوات الاختياري
1. فعّل Manage Server (Manage Guild) للبوت في السيرفر ليتمكن من جلب عدادات الدعوات. لا تعطه Administrator لهذا الغرض.
2. في Cloudflare Worker Settings > Variables and Secrets، أضف Secret باسم DISCORD_BOT_TOKEN (توكن البوت الرسمي من Discord Developer Portal، وليس توكن حسابك الشخصي) وSecret باسم TRACKER_KEY (قيمة عشوائية طويلة من اختيارك). لا تضع أي توكن أو مفتاح في GitHub أو في رسائل Discord. لا تعيد توليد التوكن إن كنت لا تحتاج لذلك، وإلا حدّث BDFD أيضًا.
3. أنشئ أمرًا مؤقتًا للمشرفين Trigger: !syncinvites، واستعمل BDFD-sync.txt. استبدل عنوان Worker وYOUR_TRACKER_KEY بالقيمة نفسها في إعدادات Secret. المفتاح الثاني فقط يوضع في كود BDFD الخاص، لا توكن البوت. شغّل الأمر مرة قبل دخول الأعضاء وتأكد من synced. أعد المزامنة عند الحاجة، مثل تغييرات كبيرة في الدعوات.
4. استبدل رد onJoined بكود BDFD-welcome-tracked.txt، مع تعديل العنوان والمفتاح. لا تضف callback ثانيًا.
5. الاختبار: أنشئ رابط دعوة عادي متعدد الاستخدامات، ثم نفذ المزامنة ودع عضوًا يجرب الدخول. يجب أن يظهر By: <@inviter_id> إذا زاد عداد دعوة واحدة بواحد.

## حدود التتبع
Discord لا يرسل كود الدعوة الذي استعمله العضو مباشرةً في حدث الانضمام. المقارنة بين العدادات استدلال فقط. الدعوات المحذوفة أو أحادية الاستخدام والـVanity URL والانضمامات المتزامنة وتغيرات العدادات قد تؤدي إلى Unknown أو نسبة خاطئة في بعض الحالات. لا يستخدم النظام اسمًا عشوائيًا عند عدم العثور على زيادة وحيدة. يجب إعداد المزامنة مسبقًا. قد يفشل طلب HTTP في BDFD نفسه عند انقطاع الشبكة؛ استخدم النسخة البسيطة إذا واجهت مشاكل.

## التصميم والاختبار
قالب PNG Alpha مستخرج من معاينة Welcome السابقة، وهو ليس نسخة مطابقة بالبكسل للصورة الأولى التي كانت تقول Rush. فتحة الأفتار بيضاوية كما في المرجع، ويتم قص الأفتار داخلها. تم فحص القالب بصريًا على خلفية Discord الداكنة وفحص الشفافية باستخدام Pillow. تم فحص صياغة JavaScript محليًا. لم يُنشر المشروع ولم يختبر مع BDFD الحقيقي أو تشغيل Resvg على Cloudflare، ولا توجد أسرار مرفقة.
