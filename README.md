<div align="center">
  <img src="docs/assets/hero-banner.svg" alt="رازی رباتیک — استودیوی طراحی سه‌بعدی ربات" width="100%" />

  <br />

  <p>
    <a href="https://razirobotic.ir/ert">
      <img src="https://img.shields.io/badge/Live_App-razirobotic.ir%2Fert-F97316?style=flat-square&logo=googlechrome&logoColor=white" alt="باز کردن نسخه زنده" />
    </a>
    <img src="https://img.shields.io/badge/React-19-111822?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
    <img src="https://img.shields.io/badge/Three.js-WebGL-111822?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js" />
    <img src="https://img.shields.io/badge/TypeScript-5+-111822?style=flat-square&logo=typescript&logoColor=3178C6" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Backend-PHP_8.1%2B_%7C_Node.js-111822?style=flat-square&logo=mysql&logoColor=F97316" alt="Dual Backend" />
  </p>
</div>

<div dir="rtl">

<br />

قبل از اینکه بری سراغ سفارش قطعه، برش لیزر یا پرینت سه‌بعدی، معمولاً همه‌چیز روی کاغذ خوبه تا وقتی که باتری جا نمی‌شه یا وزن می‌افته یه طرف. **رازی رباتیک** رو ساختم تا همون اول توی مرورگر ربات رو با ابعاد واقعی ببندی، وزن و مرکز ثقل رو چک کنی و لیست قطعاتت رو همزمان دربیاری.

همه‌چیز فارسی و راست‌به‌چپه، بدون نیاز به نصب نرم‌افزار سنگین کار می‌کنه و هم روی سرور **Node.js** بالا میاد هم روی **هاست اشتراکی معمولی (PHP و MySQL)**.

</div>

<br />

<div align="center">
  <img src="docs/assets/studio-demo.gif" alt="نمای سه‌بعدی زنده راور چهارچرخ داخل استودیوی رازی رباتیک" width="96%" />
  <br />
  <sub>چرخش زنده ربات کاوشگر ۴WD داخل محیط اصلی — بدون هیچ رندر از پیش ساخته‌شده</sub>
</div>

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

<div dir="rtl">

## از ایده تا خروجی

</div>

<div align="center">
  <img src="docs/assets/workflow.svg" alt="روند کار: انتخاب قطعه، مونتاژ سه‌بعدی، بررسی وزن و خروجی نهایی" width="100%" />
</div>

<br />

<div dir="rtl">

## محیط برنامه از نزدیک

</div>

<div align="center">
  <img src="docs/screenshots/desktop-studio.png" alt="محیط دسکتاپ با کتابخانه ۱۱۴ قطعه واقعی" width="100%" />
  <br />
  <sub>نمای دسکتاپ با کتابخانه قطعات (چرخ، شاسی، سنسور و بردهای الکترونیکی با اندازه میلی‌متری)</sub>
</div>

<br />

<table width="100%">
  <tr>
    <td width="67%" align="center" valign="top">
      <img src="docs/screenshots/desktop-ai.png" alt="ساخت پرامپت و ایمپورت JSON در پنجره هوش مصنوعی" width="100%" />
      <br />
      <sub>پنجره ساخت پرامپت و تبدیل مستقیم <code>JSON</code> به مدل سه‌بعدی</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <img src="docs/screenshots/mobile-studio.png" alt="نمای موبایل رازی رباتیک" width="100%" />
      <br />
      <sub>نسخه موبایل با نوار ابزار پایینی</sub>
    </td>
  </tr>
</table>

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

<div dir="rtl">

## چه چیزهایی توش هست؟

- **۱۱۴ قطعه واقعی با اندازه میلی‌متری:** از صفحه شاسی و پروفیل آلومینیوم `2020/2040/3030` گرفته تا موتور، چرخ، لیدار، دوربین استریو، درایور و باتری (`29` قطعه بدنه، `33` محرک، `19` سنسور و `33` الکترونیک).
- **ابزارهای واقعی مونتاژ:** جابجایی، چرخش، مقیاس، قفل و مخفی‌سازی، کپی و آینه‌سازی قطعات، چسبش خودکار به زمین و شاسی (Snap)، نمایش منفجرشده، نمایش مرکز ثقل و Undo/Redo.
- **۴ الگوی آماده برای شروع سریع:** راور `4WD`، بازوی ۵ محوره، کوادکوپتر `X-Frame` و ربات مسیریاب — لازم نیست هر بار از صفحه خالی شروع کنی.
- **پنجره هوش مصنوعی و `JSON`:** یه توضیح کوتاه از رباتت می‌دی، پرامپت استاندارد می‌سازه که به هر مدل هوش مصنوعی بدی؛ خروجی `JSON` رو هم همون‌جا اعتبارسنجی می‌کنه و تبدیل به مدل سه‌بعدی می‌کنه.
- **حساب‌کتاب زنده (BOM):** وزن کل، ابعاد نهایی (`mm`)، مصرف توان، تخمین هزینه و خروجی `CSV` از لیست قطعات همزمان با هر تغییر به‌روز می‌شه.
- **ورود و خروج فایل:** باز کردن و خروجی گرفتن در فرمت‌های `STL`، `OBJ`، `GLB`، `GLTF`، `JSON`، `PNG` و گرفتن بکاپ دیتابیس به‌صورت `.sql`.
- **ذخیره خودکار و دیتابیس بی‌دردسر:** تغییراتت خودکار ذخیره می‌شن. بار اول که پروژه وصل بشه، جدول‌های MySQL (`robot_projects`، `robot_bom_items`، `robot_ai_history`، `studio_settings`) و داده‌های اولیه خودشون ساخته می‌شن.
- **لایه امنیت:** رمز مدیریت اختیاریه (از طریق متغیر محیطی `STUDIO_ADMIN_PASSWORD` یا از داخل منوی پروژه‌ها). پسوردها هش می‌شن، توکن‌های نشست سمت سرور چک می‌شن، محدودیت نرخ درخواست و کنترل حجم آپلودها فعاله (`25MB` برای فایل سه‌بعدی و `2MB` برای `JSON`) و فایل‌های داده `PHP` هم با `.htaccess` قفل هستن.

</div>

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

<div dir="rtl">

## راه‌اندازی

> توی بعضی نسخه‌های `npm` به‌خاطر تداخل نسخه اختیاری `esbuild` با `vite` ممکنه ارور `ERESOLVE` بده؛ پس برای نصب حتماً `--legacy-peer-deps` رو بذار.

### روی هاست اشتراکی معمولی (cPanel / DirectAdmin + PHP 8.1)

```bash
git clone https://github.com/<USERNAME>/razi-robotic-studio.git
cd razi-robotic-studio

npm install --legacy-peer-deps
npm run build:ert
```

1. هرچی داخل پوشه `dist/` ساخته شد (با فایل مخفی `.htaccess` و پوشه `api/`) بریز داخل `public_html/ert/`.
2. اطلاعات دیتابیس MySQL هاستت رو توی `api/config.php` وارد کن.
3. سایت رو باز کن؛ جدول‌ها و پروژه‌های نمونه خودشون ساخته می‌شن.

### اجرا روی سیستم یا سرور Node.js

```bash
npm install --legacy-peer-deps
cp .env.example .env   # اختیاری — برای تنظیمات MySQL و رمز مدیریت
npm run dev            # روی پورت 3000
```

برای بالا آوردن نسخه نهایی روی سرور:

```bash
npm run build
NODE_ENV=production PORT=3000 npx tsx server.ts
```

</div>

<br />

<div dir="rtl">
<details>
<summary><b>ساختار پوشه‌های پروژه</b></summary>
<br />

<div dir="ltr">

```text
razi-robotic-studio/
├── database/schema.sql       # اسکیمای مرجع MySQL
├── docs/
│   ├── assets/               # بنر متحرک، جداکننده، فلو و دمو GIF
│   └── screenshots/          # اسکرین‌شات‌های واقعی دسکتاپ، AI و موبایل
├── public/
│   ├── .htaccess             # تنظیمات مسیر و امنیت هاست اشتراکی
│   └── api/                  # بک‌اند کامل PHP 8.1+ (PDO MySQL)
│       ├── index.php         # روتر اصلی API
│       ├── config.php        # تنظیمات اتصال دیتابیس و رمز
│       ├── db.php            # ساخت خودکار جدول‌ها و Seed
│       ├── security.php      # اعتبارسنجی، CSRF، Rate Limit و هدرها
│       ├── sql_export.php    # بکاپ‌گیری امن SQL
│       └── seed.json         # پروژه‌های نمونه اولیه
├── server/                   # ماژول‌های بک‌اند Node.js
│   ├── authStore.ts
│   ├── db.ts
│   ├── dbConfig.ts
│   ├── security.ts
│   └── sqlExport.ts
├── server.ts                 # نقطه ورود Express + Vite
└── src/
    ├── App.tsx               # هسته استودیو و ذخیره خودکار
    ├── components/           # پنل‌ها، مودال‌ها و نوار ابزار
    └── robotics/             # کاتالوگ ۱۱۴ قطعه، موتور هندسه، BOM و I/O
```

</div>
</details>

<details>
<summary><b>اجرای تست‌ها</b></summary>
<br />

<div dir="ltr">

```bash
npx --yes tsx --test \
  src/robotics/spatial.test.ts \
  src/robotics/blueprint.test.ts \
  server/sqlExport.test.ts \
  server/security.test.ts \
  server/dbConfig.test.ts
```

</div>
</details>
</div>

<br />

<img src="docs/assets/divider.svg" alt="" width="100%" />

<div align="center">
  <sub>
    نسخه زنده: <a href="https://razirobotic.ir/ert"><b>razirobotic.ir/ert</b></a>
    &nbsp;·&nbsp;
    React 19 · Three.js · TypeScript · Tailwind v4 · MySQL · PHP 8.1+
  </sub>
</div>
