export type PartCategory = 'chassis' | 'drive' | 'sensor' | 'electronics' | 'custom';

export type PartType =
  // Chassis, Frame & Mechanical
  | 'chassis_plate'
  | 'octagonal_chassis'
  | 'extrusion_rail'
  | 'carbon_tube'
  | 'hex_standoff'
  | 'l_bracket'
  | 'enclosure_box'
  | 'bearing_block'
  | 'shaft_coupler'
  | 'spur_gear'
  | 'timing_pulley'
  | 'pan_tilt_bracket'
  // Drive, Wheels & Actuators
  | 'wheel_assembly'
  | 'mecanum_wheel'
  | 'omni_wheel'
  | 'caster_wheel'
  | 'tank_track'
  | 'dc_motor'
  | 'stepper_motor'
  | 'servo_motor'
  | 'brushless_motor'
  | 'linear_actuator'
  | 'arm_link'
  | 'gripper'
  // Sensors & Vision
  | 'lidar_turret'
  | 'ultrasonic_sensor'
  | 'camera_module'
  | 'depth_camera'
  | 'line_sensor'
  | 'imu_module'
  | 'gps_module'
  | 'load_cell'
  | 'rotary_encoder'
  // Electronics, Compute & Power
  | 'controller_pcb'
  | 'sbc_board'
  | 'arduino_board'
  | 'esp32_board'
  | 'motor_driver'
  | 'relay_module'
  | 'buck_converter'
  | 'lipo_battery'
  | 'battery_18650_pack'
  | 'oled_display'
  | 'character_lcd'
  | 'cooling_fan'
  | 'estop_button'
  | 'solar_panel'
  | 'antenna_module'
  | 'imported_mesh';

export type MaterialId =
  | 'anodized_dark'
  | 'brushed_aluminum'
  | 'carbon_fiber'
  | 'pla_orange'
  | 'abs_slate'
  | 'brass'
  | 'rubber'
  | 'pcb_green'
  | 'acrylic_glass'
  | 'titanium';

export type ViewportTheme = 'graphite' | 'studio' | 'white';

export type TransformMode = 'select' | 'translate' | 'rotate' | 'scale';

export type CameraPreset = 'iso' | 'front' | 'top' | 'side';

export type Vec3 = [number, number, number];

export interface RobotPart {
  id: string;
  name: string;
  type: PartType;
  category: PartCategory;
  /** Position in scene units where 1 unit = 100mm (10cm), Y-up, ground Y=0 */
  position: Vec3;
  /** Rotation in degrees [rx, ry, rz] */
  rotation: Vec3;
  /** Scale multiplier [sx, sy, sz] */
  scale: Vec3;
  /** Physical dimensions override in mm for parametric chassis/frame parts */
  dimensionsMm?: {
    width?: number;
    height?: number;
    depth?: number;
  };
  material: MaterialId;
  /** Optional custom hex color override, e.g. "#f97316" */
  color?: string;
  /** Mass in grams */
  massG: number;
  /** Estimated unit price in Toman */
  unitPriceToman: number;
  /** Estimated current draw in mA (for electronics/actuators) */
  powerMa: number;
  /** Optional note for BOM */
  notes?: string;
  /** Whether part is hidden in viewport */
  visible?: boolean;
  /** Whether part is locked from selection/drag */
  locked?: boolean;
  /** Optional serialized geometry reference for imported STL/OBJ (stored in browser memory/session) */
  importedAssetId?: string;
  importedFileName?: string;
  /** Optional catalog SKU identifier for exact BOM grouping */
  sku?: string;
  /** Optional real-world hardware model code */
  modelCode?: string;
}

export interface CustomBomEntry {
  id: string;
  label: string;
  category: PartCategory;
  quantity: number;
  unitMassG: number;
  unitPriceToman: number;
  powerMa: number;
  notes?: string;
}

export interface RobotProject {
  id: string;
  name: string;
  description: string;
  category: string;
  parts: RobotPart[];
  customBom: CustomBomEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  category: string;
  partCount: number;
  totalMassG: number;
  estimatedCostToman: number;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogItem {
  id: string;
  type: Exclude<PartType, 'imported_mesh'>;
  category: Exclude<PartCategory, 'custom'>;
  subcategory: string;
  label: string;
  modelCode: string;
  shortDesc: string;
  voltage?: string;
  specs?: string;
  defaultMaterial: MaterialId;
  defaultColor?: string;
  defaultMassG: number;
  defaultPriceToman: number;
  defaultPowerMa: number;
  defaultDimensionsMm: {
    width: number;
    height: number;
    depth: number;
  };
}

export interface MaterialSpec {
  id: MaterialId;
  label: string;
  color: string;
  roughness: number;
  metalness: number;
  clearcoat?: number;
  opacity?: number;
  transparent?: boolean;
}

export interface EngineeringSummary {
  partCount: number;
  totalMassG: number;
  totalPowerMa: number;
  estimatedCostToman: number;
  centerOfGravityMm: Vec3;
  boundsMm: {
    width: number;
    height: number;
    depth: number;
    min: Vec3;
    max: Vec3;
  };
  massByCategory: Record<PartCategory, number>;
}

export interface BomRow {
  key: string;
  type: PartType | 'custom_bom';
  label: string;
  category: PartCategory;
  quantity: number;
  unitMassG: number;
  totalMassG: number;
  unitPriceToman: number;
  totalPriceToman: number;
  unitPowerMa: number;
  totalPowerMa: number;
  notes?: string;
  isCustom?: boolean;
  customId?: string;
}

export interface ParsedBlueprintResult {
  ok: boolean;
  error?: string;
  warnings: string[];
  name?: string;
  description?: string;
  category?: string;
  parts: RobotPart[];
  customBom?: CustomBomEntry[];
}
