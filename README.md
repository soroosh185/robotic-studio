<div dir="rtl" align="center">

# 🤖 استودیوی طراحی رباتیک رازی
### **Razi Robotic Studio**

**استودیوی سه‌بعدی تحت وب برای طراحی، مونتاژ و تحلیل مهندسی ربات‌ها — کاملاً فارسی، سریع و آماده استقرار**

<p>
  <a href="https://razirobotic.ir/ert">
    <img src="https://img.shields.io/badge/Live_Demo-razirobotic.ir%2Fert-F97316?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Live Demo" />
  </a>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Three.js-3D_CAD-000000?style=for-the-badge&logo=threedotjs&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/TypeScript-Ready-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/MySQL-Auto_Setup-4479A1?style=for-the-badge&logo=mysql&logoColor=white" alt="MySQL" />
  <img src="https://img.shields.io/badge/PHP_8.1%2B_%7C_Node.js-Dual_Backend-777BB4?style=for-the-badge&logo=php&logoColor=white" alt="Dual Backend" />
</p>

<br />

<img src="docs/screenshots/desktop-studio.png" alt="محیط اصلی استودیوی سه‌بعدی رازی رباتیک" width="100%" />

</div>

---

<div dir="rtl">

## ✨ معرفی

**رازی رباتیک (Razi Robotic Studio)** یک محیط **CAD سه‌بعدی تحت وب** با رابط کاربری کاملاً فارسی (`RTL`) است که به شما اجازه می‌دهد ربات‌ها را با **۱۱۴ قطعه واقعی و دارای ابعاد دقیق میلی‌متری** طراحی کنید، وزن و مرکز ثقل و لیست مواد (BOM) را به‌صورت زنده محاسبه کنید، از مدل‌های هوش مصنوعی برای ساخت نقشه `JSON` کمک بگیرید و خروجی‌های استاندارد مهندسی بگیرید.

این پروژه با **دو بک‌اند هم‌سازگار** ساخته شده است تا هم روی **هاست‌های اشتراکی معمولی (cPanel / DirectAdmin با PHP و MySQL)** و هم روی **سرورهای Node.js** به‌راحتی اجرا شود.

---

## 📸 تصاویر واقعی محیط برنامه

<table>
  <tr>
    <td width="68%" align="center" valign="top">
      <img src="docs/screenshots/desktop-ai.png" alt="پنجره طراحی با هوش مصنوعی و JSON Blueprint" width="100%" />
      <br />
      <sub><b>طراحی با هوش مصنوعی و تبدیل JSON به مدل سه‌بعدی</b></sub>
    </td>
    <td width="32%" align="center" valign="top">
      <img src="docs/screenshots/mobile-studio.png" alt="نمای ریسپانسیو موبایل رازی رباتیک" width="100%" />
      <br />
      <sub><b>نمایش ریسپانسیو موبایل</b></sub>
    </td>
  </tr>
</table>

---

## 🚀 قابلیت‌های کلیدی

| بخش | امکانات |
| :--- | :--- |
| **کتابخانه قطعات واقعی** | **۱۱۴ قطعه مهندسی** با ابعاد واقعی بر حسب میلی‌متر در دسته‌های **بدنه (۲۹)**، **محرک (۳۳)**، **سنسور (۱۹)** و **الکترونیک (۳۳)** |
| **فضای کار سه‌بعدی (CAD)** | انتخاب، جابجایی، چرخش، مقیاس‌دهی، قفل/مخفی‌سازی، کپی و آینه‌سازی قطعات، چسبش به زمین و شاسی (Snap)، نمایش منفجرشده (Exploded View)، نمایش مرکز ثقل (CoG) و Undo/Redo |
| **طراحی با هوش مصنوعی** | ساخت خودکار پرامپت مهندسی سازگار با همه مدل‌های AI + اعتبارسنجی زنده و ایمپورت مستقیم فایل یا کد `JSON` به مدل سه‌بعدی |
| **تحلیل مهندسی و BOM** | محاسبه خودکار تعداد قطعات، وزن کل، ابعاد نهایی (`mm`)، تخمین قیمت، مصرف توان و خروجی `CSV` از لیست مواد |
| **ورود و خروج استاندارد** | پشتیبانی از **STL / OBJ / GLB / GLTF / JSON / PNG** و همچنین خروجی پشتیبان **MySQL `.sql`** |
| **قالب‌های آماده شروع** | راور چهارچرخ (`4WD Rover`)، بازوی رباتیک ۵ محوره (`5-DOF Arm`)، کوادکوپتر (`X-Frame`) و ربات مسیریاب (`Line Follower`) |
| **ذخیره‌سازی خودکار و بدون دردسر** | Auto-Save هوشمند با تاخیر کنترل‌شده، ساخت خودکار جدول‌های MySQL (`robot_projects`، `robot_bom_items`، `robot_ai_history`، `studio_settings`) و درج داده اولیه |
| **امنیت لایه‌بندی‌شده** | امکان تنظیم رمز مدیریت (`STUDIO_ADMIN_PASSWORD` یا از داخل پنل پروژه‌ها)، هشینگ امن رمز، توکن‌های HMAC-SHA256، محافظت CSRF، محدودیت نرخ درخواست (Rate Limiting)، هدرهای امنیتی و کنترل حجم آپلودها |

---

## 🛠️ فناوری‌های استفاده‌شده

- **Frontend:** React 19 · TypeScript · Vite 8 · Tailwind CSS v4 · Lucide Icons
- **3D Engine:** Three.js (`GLTFLoader`, `STLLoader`, `OBJLoader` و صادرکننده‌های سه‌بعدی)
- **Backend (Node.js):** Express · Zod · `mysql2/promise`
- **Backend (Shared Hosting):** PHP 8.1+ · PDO MySQL · `.htaccess`
- **Database:** MySQL (ایجاد خودکار اسکیما و Seed اولیه)

---

## 📦 راهنمای نصب و استقرار

> **نکته مهم هنگام نصب پکیج‌ها:** به‌دلیل ناسازگاری `peerOptional` بین نسخه‌های `vite` و `esbuild`، دستور نصب را حتماً با پرچم `--legacy-peer-deps` اجرا کنید.

### ۱) اجرا روی کامپیوتر یا سرور Node.js

```bash
# 1. کلون کردن مخزن
git clone https://github.com/<USERNAME>/razi-robotic-studio.git
cd razi-robotic-studio

# 2. نصب وابستگی‌ها
npm install --legacy-peer-deps

# 3. ساخت فایل تنظیمات محیطی (اختیاری)
cp .env.example .env

# 4. اجرای محیط توسعه (روی پورت 3000)
npm run dev
```

برای اجرای نسخه پروداکشن روی سرور Node.js:

```bash
npm run build
NODE_ENV=production PORT=3000 npx tsx server.ts
```

### ۲) استقرار روی هاست اشتراکی معمولی (cPanel / DirectAdmin + PHP 8.1+)

```bash
# 1. نصب وابستگی‌ها
npm install --legacy-peer-deps

# 2. ساخت خروجی آماده برای مسیر /ert/
npm run build:ert
```

سپس:
1. تمام محتویات داخل پوشه `dist/` (شامل فایل‌های مخفی `.htaccess` و پوشه `api/`) را داخل `public_html/ert/` آپلود کنید.
2. اطلاعات دیتابیس MySQL هاست خود را در فایل `api/config.php` وارد کنید.
3. با اولین باز شدن سایت، جدول‌های دیتابیس و داده‌های نمونه **به‌صورت خودکار** ایجاد می‌شوند.

---

## 📁 ساختار پروژه

```text
razi-robotic-studio/
├── database/
│   └── schema.sql            # اسکیمای مرجع دیتابیس MySQL
├── docs/
│   └── screenshots/          # تصاویر واقعی محیط دسکتاپ و موبایل
├── public/
│   ├── .htaccess             # تنظیمات مسیر‌دهی و امنیت برای هاست اشتراکی
│   └── api/                  # بک‌اند کامل PHP 8.1+ (PDO MySQL)
│       ├── index.php         # روتر اصلی API
│       ├── config.php        # تنظیمات اتصال به دیتابیس و رمز
│       ├── db.php            # ساخت خودکار جداول و Seed
│       ├── security.php      # اعتبارسنجی، CSRF، Rate Limit و هدرها
│       ├── sql_export.php    # خروجی امن پشتیبان SQL
│       └── seed.json         # داده‌های اولیه پروژه‌ها
├── server/                   # ماژول‌های بک‌اند Node.js
│   ├── authStore.ts          # مدیریت رمز و توکن‌های نشست
│   ├── db.ts                 # اتصال و راه‌اندازی خودکار MySQL
│   ├── dbConfig.ts           # پارس و مدیریت پیکربندی دیتابیس
│   ├── security.ts           # لایه‌های امنیتی سرور
│   └── sqlExport.ts          # خروجی پشتیبان SQL
├── server.ts                 # نقطه ورود Express + Vite
└── src/
    ├── App.tsx               # هسته اصلی استودیو و Auto-Save
    ├── components/           # کامپوننت‌های رابط کاربری، مودال‌ها و پنل‌ها
    └── robotics/             # کاتالوگ ۱۱۴ قطعه، موتور هندسه، BOM و I/O سه‌بعدی
```

---

## 🧪 اجرای تست‌ها

برای اجرای تست‌های واحد منطق هندسی، Blueprint، امنیت، تنظیمات دیتابیس و خروجی SQL:

```bash
npx --yes tsx --test \
  src/robotics/spatial.test.ts \
  src/robotics/blueprint.test.ts \
  server/sqlExport.test.ts \
  server/security.test.ts \
  server/dbConfig.test.ts
```

---

## 🔐 امنیت

- **عدم ذخیره کلید یا رمز در کد فرانت‌اند** — تمام بررسی‌های حساس فقط سمت سرور انجام می‌شوند.
- **حالت رمز مدیریت اختیاری** — در صورت نیاز می‌توانید از طریق متغیر `STUDIO_ADMIN_PASSWORD` یا از داخل منوی **پروژه‌ها ← تنظیم رمز** دسترسی ویرایش و ذخیره را قفل کنید.
- **اعتبارسنجی سخت‌گیرانه فایل‌ها** — محدودیت حجم (`25MB` برای مدل‌های سه‌بعدی و `2MB` برای `JSON`) و مسدودسازی لینک‌های خارجی درون فایل‌های `.gltf`.
- **محافظت از فایل‌های داده PHP** — استفاده از قوانین `.htaccess` و گارد اجرایی `<?php exit; ?>` در فایل‌های ذخیره پشتیبان.

---

<div align="center">

ساخته‌شده با ❤️ برای جامعه رباتیک فارسی‌زبان  
**[مشاهده نسخه زنده در razirobotic.ir/ert](https://razirobotic.ir/ert)**

</div>

</div>
