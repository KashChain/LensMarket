import {
  Aperture,
  Backpack,
  BatteryCharging,
  Camera,
  HardDrive,
  Lightbulb,
  Mic,
  Send,
  Sparkles,
  Sun,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  camera: Camera,
  aperture: Aperture,
  lightbulb: Lightbulb,
  telescope: Sun,
  drone: Send,
  mic: Mic,
  battery: BatteryCharging,
  memory: HardDrive,
  backpack: Backpack,
  sparkles: Sparkles,
};

export function CategoryIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = ICONS[icon] ?? Camera;
  return <Icon className={className} width={22} height={22} strokeWidth={1.9} aria-hidden />;
}
