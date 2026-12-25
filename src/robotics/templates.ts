import { createPartFromCatalog } from './catalog';
import type { RobotProject } from './types';

export interface RobotTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  build: () => RobotProject;
}

function nowIso(): string {
  return new Date().toISOString();
}

export const ROBOT_TEMPLATES: RobotTemplate[] = [
  {
    id: 'rover_4wd',
    name: 'ربات کاوشگر رازی ۱ (4WD)',
    category: 'rover',
    description:
      'ربات چهارچرخ خودران با شاسی دوطبقه آلومینیومی، ۴ موتور گیربکس‌دار، اسکنر لایدار ۳۶۰ درجه، دوربین استریو، سنسور اولتراسونیک و برد کنترلر مرکزی.',
    build: () => {
      const ts = nowIso();
      return {
        id: 'proj-rover-4wd-razi',
        name: 'ربات کاوشگر رازی ۱ (4WD)',
        category: 'rover',
        description:
          'ربات چهارچرخ خودران با شاسی دوطبقه آلومینیومی، اسکنر لایدار، دوربین استریو و سیستم تغذیه لیتیوم‌پلیمر.',
        createdAt: ts,
        updatedAt: ts,
        customBom: [
          {
            id: 'bom-fasteners',
            label: 'ست پیچ و مهره M3 استیل',
            category: 'chassis',
            quantity: 1,
            unitMassG: 65,
            unitPriceToman: 120000,
            powerMa: 0,
            notes: 'اتصالات شاسی و موتورها',
          },
          {
            id: 'bom-wiring',
            label: 'دسته‌سیم سیلیکونی و کانکتور XT60',
            category: 'electronics',
            quantity: 1,
            unitMassG: 48,
            unitPriceToman: 185000,
            powerMa: 0,
            notes: 'کابل‌کشی قدرت و سیگنال',
          },
        ],
        parts: [
          // Main Lower Chassis Plate (sits cleanly at Y=0.67 above the motor housings spanning 0.29..0.67)
          createPartFromCatalog('chassis_plate', {
            id: 'rover-chassis-low',
            name: 'شاسی اصلی (طبقه پایین)',
            position: [0, 0.67, 0],
            dimensionsMm: { width: 215, height: 10, depth: 310 },
            material: 'anodized_dark',
            massG: 360,
          }),
          // Upper Sensor Deck (carbon fiber weave resting on 55mm standoffs at Y=1.32)
          createPartFromCatalog('chassis_plate', {
            id: 'rover-chassis-top',
            name: 'عرشه سنسور (طبقه بالا)',
            position: [0, 1.32, -0.06],
            dimensionsMm: { width: 195, height: 8, depth: 255 },
            material: 'carbon_fiber',
            massG: 210,
          }),
          // Four Brass Standoffs connecting lower deck (top Y=0.77) to upper deck (bottom Y=1.32)
          createPartFromCatalog('hex_standoff', {
            id: 'rover-standoff-fl',
            name: 'اسپیسر جلو چپ',
            position: [-0.82, 0.77, 0.92],
            dimensionsMm: { width: 10, height: 55, depth: 10 },
          }),
          createPartFromCatalog('hex_standoff', {
            id: 'rover-standoff-fr',
            name: 'اسپیسر جلو راست',
            position: [0.82, 0.77, 0.92],
            dimensionsMm: { width: 10, height: 55, depth: 10 },
          }),
          createPartFromCatalog('hex_standoff', {
            id: 'rover-standoff-bl',
            name: 'اسپیسر عقب چپ',
            position: [-0.82, 0.77, -1.04],
            dimensionsMm: { width: 10, height: 55, depth: 10 },
          }),
          createPartFromCatalog('hex_standoff', {
            id: 'rover-standoff-br',
            name: 'اسپیسر عقب راست',
            position: [0.82, 0.77, -1.04],
            dimensionsMm: { width: 10, height: 55, depth: 10 },
          }),
          // Four Rubber & Alloy Wheels seated flush at Y=0 (radius 0.48 -> axle Y=0.48)
          createPartFromCatalog('wheel_assembly', {
            id: 'rover-wheel-fl',
            name: 'چرخ جلو چپ',
            position: [-1.32, 0, 0.98],
            dimensionsMm: { width: 46, height: 96, depth: 96 },
            color: '#f97316',
          }),
          createPartFromCatalog('wheel_assembly', {
            id: 'rover-wheel-fr',
            name: 'چرخ جلو راست',
            position: [1.32, 0, 0.98],
            rotation: [0, 180, 0],
            dimensionsMm: { width: 46, height: 96, depth: 96 },
            color: '#f97316',
          }),
          createPartFromCatalog('wheel_assembly', {
            id: 'rover-wheel-bl',
            name: 'چرخ عقب چپ',
            position: [-1.32, 0, -0.98],
            dimensionsMm: { width: 46, height: 96, depth: 96 },
            color: '#f97316',
          }),
          createPartFromCatalog('wheel_assembly', {
            id: 'rover-wheel-br',
            name: 'چرخ عقب راست',
            position: [1.32, 0, -0.98],
            rotation: [0, 180, 0],
            dimensionsMm: { width: 46, height: 96, depth: 96 },
            color: '#f97316',
          }),
          // Four Geared DC Motors tucked cleanly under lower deck (center Y=0.48 matches wheel axle)
          createPartFromCatalog('dc_motor', {
            id: 'rover-motor-fl',
            name: 'موتور جلو چپ',
            position: [-0.74, 0.29, 0.98],
          }),
          createPartFromCatalog('dc_motor', {
            id: 'rover-motor-fr',
            name: 'موتور جلو راست',
            position: [0.74, 0.29, 0.98],
            rotation: [0, 180, 0],
          }),
          createPartFromCatalog('dc_motor', {
            id: 'rover-motor-bl',
            name: 'موتور عقب چپ',
            position: [-0.74, 0.29, -0.98],
          }),
          createPartFromCatalog('dc_motor', {
            id: 'rover-motor-br',
            name: 'موتور عقب راست',
            position: [0.74, 0.29, -0.98],
            rotation: [0, 180, 0],
          }),
          // Electronics Bay (Lower Deck top Y=0.77)
          createPartFromCatalog('lipo_battery', {
            id: 'rover-battery',
            name: 'پک باتری لیتیوم‌پلیمر 3S',
            position: [0, 0.77, -0.35],
            rotation: [0, 90, 0],
          }),
          createPartFromCatalog('motor_driver', {
            id: 'rover-driver-f',
            name: 'درایور موتورهای جلو',
            position: [-0.46, 0.77, 0.55],
          }),
          createPartFromCatalog('motor_driver', {
            id: 'rover-driver-b',
            name: 'درایور موتورهای عقب',
            position: [0.46, 0.77, 0.55],
          }),
          // Upper Deck Electronics & Sensors (top Y=1.40)
          createPartFromCatalog('lidar_turret', {
            id: 'rover-lidar',
            name: 'اسکنر لایدار ۳۶۰ درجه',
            position: [0, 1.4, 0.14],
          }),
          createPartFromCatalog('controller_pcb', {
            id: 'rover-controller',
            name: 'برد کنترلر اصلی (SBC)',
            position: [0, 1.4, -0.75],
            rotation: [0, 0, 0],
          }),
          createPartFromCatalog('camera_module', {
            id: 'rover-camera',
            name: 'دوربین استریو جلو',
            position: [0, 1.4, 0.96],
          }),
          createPartFromCatalog('ultrasonic_sensor', {
            id: 'rover-ultra',
            name: 'سنسور اولتراسونیک جلو',
            position: [0, 0.77, 1.46],
          }),
          createPartFromCatalog('oled_display', {
            id: 'rover-oled',
            name: 'نمایشگر وضعیت OLED',
            position: [0, 1.4, -1.24],
            rotation: [0, 180, 0],
          }),
        ],
      };
    },
  },
  {
    id: 'robotic_arm_5dof',
    name: 'بازوی رباتیک ۵ محور رومیزی',
    category: 'arm',
    description:
      'بازوی صنعتی آموزشی ۵ درجه آزادی با پایه چرخان، ۳ مفصل سروو گشتاور بالا، لینک‌های تقویت‌شده و گریپر دو‌انگشتی.',
    build: () => {
      const ts = nowIso();
      return {
        id: 'proj-arm-5dof',
        name: 'بازوی رباتیک ۵ محور رومیزی',
        category: 'arm',
        description: 'بازوی رباتیک دقیق برای برداشتن و جابجایی قطعات سبک روی میز کار.',
        createdAt: ts,
        updatedAt: ts,
        customBom: [],
        parts: [
          createPartFromCatalog('chassis_plate', {
            id: 'arm-base',
            name: 'پایه سنگین میز کار',
            position: [0, 0, 0],
            dimensionsMm: { width: 220, height: 18, depth: 220 },
            material: 'anodized_dark',
            massG: 680,
          }),
          createPartFromCatalog('enclosure_box', {
            id: 'arm-turret',
            name: 'محفظه گردان محور پایه',
            position: [0, 0.18, 0],
            dimensionsMm: { width: 112, height: 54, depth: 112 },
            material: 'brushed_aluminum',
            massG: 240,
          }),
          createPartFromCatalog('servo_motor', {
            id: 'arm-servo-base',
            name: 'سروو شانه (محور ۲)',
            position: [0, 0.72, 0],
          }),
          createPartFromCatalog('arm_link', {
            id: 'arm-link-1',
            name: 'بازوی اصلی پایین',
            position: [0, 0.92, -0.02],
            rotation: [12, 0, 0],
            dimensionsMm: { width: 40, height: 180, depth: 36 },
            material: 'pla_orange',
          }),
          createPartFromCatalog('servo_motor', {
            id: 'arm-servo-elbow',
            name: 'سروو آرنج (محور ۳)',
            position: [0, 2.38, 0.3],
          }),
          createPartFromCatalog('arm_link', {
            id: 'arm-link-2',
            name: 'ساعد بالایی',
            position: [0, 2.48, 0.32],
            rotation: [75, 0, 0],
            dimensionsMm: { width: 34, height: 155, depth: 30 },
            material: 'titanium',
          }),
          createPartFromCatalog('gripper', {
            id: 'arm-gripper',
            name: 'گریپر دو‌انگشتی',
            position: [0, 2.66, 1.82],
            rotation: [0, 0, 0],
          }),
          createPartFromCatalog('controller_pcb', {
            id: 'arm-ctrl',
            name: 'برد کنترلر بازو',
            position: [0, 0.18, -0.78],
          }),
        ],
      };
    },
  },
  {
    id: 'quadcopter',
    name: 'پهپاد کوادکوپتر X-Frame',
    category: 'drone',
    description:
      'قاب فیبر کربن سبک ۴ موتوره با پیشران‌های براشلس و ملخ، فلایت کنترلر مرکزی، دوربین استریو جلو و باتری 3S.',
    build: () => {
      const ts = nowIso();
      return {
        id: 'proj-quadcopter',
        name: 'پهپاد کوادکوپتر X-Frame',
        category: 'drone',
        description: 'فریم کوادکوپتر مسابقه‌ای و نقشه‌برداری با ساختار X و توزیع وزن متقارن.',
        createdAt: ts,
        updatedAt: ts,
        customBom: [],
        parts: [
          createPartFromCatalog('chassis_plate', {
            id: 'drone-center',
            name: 'صفحه مرکزی فریم',
            position: [0, 0.64, 0],
            dimensionsMm: { width: 120, height: 8, depth: 150 },
            material: 'carbon_fiber',
            massG: 110,
          }),
          createPartFromCatalog('extrusion_rail', {
            id: 'drone-arm-1',
            name: 'بازوی مورب ۱',
            position: [0, 0.52, 0],
            rotation: [0, 45, 0],
            dimensionsMm: { width: 22, height: 12, depth: 360 },
            material: 'carbon_fiber',
            massG: 65,
          }),
          createPartFromCatalog('extrusion_rail', {
            id: 'drone-arm-2',
            name: 'بازوی مورب ۲',
            position: [0, 0.52, 0],
            rotation: [0, -45, 0],
            dimensionsMm: { width: 22, height: 12, depth: 360 },
            material: 'carbon_fiber',
            massG: 65,
          }),
          createPartFromCatalog('brushless_motor', {
            id: 'drone-m1',
            name: 'موتور جلو چپ',
            position: [-1.22, 0.64, 1.22],
          }),
          createPartFromCatalog('brushless_motor', {
            id: 'drone-m2',
            name: 'موتور جلو راست',
            position: [1.22, 0.64, 1.22],
          }),
          createPartFromCatalog('brushless_motor', {
            id: 'drone-m3',
            name: 'موتور عقب چپ',
            position: [-1.22, 0.64, -1.22],
          }),
          createPartFromCatalog('brushless_motor', {
            id: 'drone-m4',
            name: 'موتور عقب راست',
            position: [1.22, 0.64, -1.22],
          }),
          createPartFromCatalog('controller_pcb', {
            id: 'drone-fc',
            name: 'برد کنترل پرواز',
            position: [0, 0.72, 0],
          }),
          createPartFromCatalog('lipo_battery', {
            id: 'drone-bat',
            name: 'باتری پرواز 3S',
            position: [0, 0.24, 0],
            rotation: [0, 90, 0],
          }),
          createPartFromCatalog('camera_module', {
            id: 'drone-cam',
            name: 'دوربین ناوبری جلو',
            position: [0, 0.72, 0.68],
          }),
          // Landing skids
          createPartFromCatalog('hex_standoff', {
            id: 'drone-leg-fl',
            name: 'پایه فرود جلو چپ',
            position: [-0.46, 0, 0.56],
            dimensionsMm: { width: 10, height: 64, depth: 10 },
          }),
          createPartFromCatalog('hex_standoff', {
            id: 'drone-leg-fr',
            name: 'پایه فرود جلو راست',
            position: [0.46, 0, 0.56],
            dimensionsMm: { width: 10, height: 64, depth: 10 },
          }),
          createPartFromCatalog('hex_standoff', {
            id: 'drone-leg-bl',
            name: 'پایه فرود عقب چپ',
            position: [-0.46, 0, -0.56],
            dimensionsMm: { width: 10, height: 64, depth: 10 },
          }),
          createPartFromCatalog('hex_standoff', {
            id: 'drone-leg-br',
            name: 'پایه فرود عقب راست',
            position: [0.46, 0, -0.56],
            dimensionsMm: { width: 10, height: 64, depth: 10 },
          }),
        ],
      };
    },
  },
  {
    id: 'line_follower',
    name: 'ربات مسیریاب سرعتی',
    category: 'competition',
    description:
      'ربات سبک مسابقه‌ای با شاسی فیبر کربن، آرایه سنسور خط‌یاب جلو، دو موتور سرعتی و باتری متمرکز در عقب.',
    build: () => {
      const ts = nowIso();
      return {
        id: 'proj-line-follower',
        name: 'ربات مسیریاب سرعتی',
        category: 'competition',
        description: 'مناسب مسابقات مسیریاب با شتاب بالا و مرکز جرم نزدیک به زمین.',
        createdAt: ts,
        updatedAt: ts,
        customBom: [],
        parts: [
          createPartFromCatalog('chassis_plate', {
            id: 'lf-chassis',
            name: 'شاسی کربنی مسابقه‌ای',
            position: [0, 0.24, 0],
            dimensionsMm: { width: 150, height: 6, depth: 210 },
            material: 'carbon_fiber',
            massG: 120,
          }),
          createPartFromCatalog('wheel_assembly', {
            id: 'lf-wl',
            name: 'چرخ محرک چپ',
            position: [-0.95, 0, -0.35],
            dimensionsMm: { width: 28, height: 62, depth: 62 },
            color: '#f97316',
          }),
          createPartFromCatalog('wheel_assembly', {
            id: 'lf-wr',
            name: 'چرخ محرک راست',
            position: [0.95, 0, -0.35],
            rotation: [0, 180, 0],
            dimensionsMm: { width: 28, height: 62, depth: 62 },
            color: '#f97316',
          }),
          createPartFromCatalog('dc_motor', {
            id: 'lf-ml',
            name: 'موتور چپ',
            position: [-0.46, 0.14, -0.35],
          }),
          createPartFromCatalog('dc_motor', {
            id: 'lf-mr',
            name: 'موتور راست',
            position: [0.46, 0.14, -0.35],
            rotation: [0, 180, 0],
          }),
          createPartFromCatalog('line_sensor', {
            id: 'lf-ir',
            name: 'آرایه سنسور خط‌یاب جلو',
            position: [0, 0.08, 1.05],
          }),
          createPartFromCatalog('controller_pcb', {
            id: 'lf-ctrl',
            name: 'میکروکنترلر مرکزی',
            position: [0, 0.3, 0.15],
          }),
          createPartFromCatalog('lipo_battery', {
            id: 'lf-bat',
            name: 'باتری تغذیه عقب',
            position: [0, 0.3, -0.62],
          }),
        ],
      };
    },
  },
  {
    id: 'empty',
    name: 'پروژه خالی (میز کار تازه)',
    category: 'custom',
    description: 'شروع طراحی کاملاً از صفر با یک صفحه شاسی آماده یا وارد کردن مدل سه‌بعدی.',
    build: () => {
      const ts = nowIso();
      return {
        id: `proj-empty-${Date.now().toString(36)}`,
        name: 'پروژه رباتیک جدید',
        category: 'custom',
        description: 'طراحی جدید در استودیوی طراحی رباتیک رازی.',
        createdAt: ts,
        updatedAt: ts,
        customBom: [],
        parts: [
          createPartFromCatalog('chassis_plate', {
            id: 'empty-base',
            name: 'صفحه پایه شروع',
            position: [0, 0, 0],
            dimensionsMm: { width: 200, height: 10, depth: 260 },
            material: 'anodized_dark',
          }),
        ],
      };
    },
  },
];

export function createDefaultProject(): RobotProject {
  return ROBOT_TEMPLATES[0].build();
}
