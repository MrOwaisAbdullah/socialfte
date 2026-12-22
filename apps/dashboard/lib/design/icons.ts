// The approved icon list: a concept the writer may name, and its Lucide icon.
// The concept names are also in packages/templates/registry.json for the worker.
import {
  BookOpen, Building2, Calendar, ChartColumn, Clock, Droplets, Flame, Gift, GraduationCap, Hammer, Heart, House,
  Leaf, Lightbulb, Lock, MapPin, MessageCircle, Monitor, Package, Percent, Phone, Ruler, Search, Settings, ShieldCheck,
  Smartphone, Sofa, Sparkles, Star, Stethoscope, Sun, Tag, Truck, Users, Wallet, Wrench, Zap, type LucideIcon,
} from 'lucide-react';

export const ICONS: Record<string, LucideIcon> = {
  delivery: Truck, warranty: ShieldCheck, size: Ruler, build: Hammer, repair: Wrench, time: Clock, date: Calendar,
  place: MapPin, call: Phone, payment: Wallet, price: Tag, discount: Percent, clean: Sparkles, natural: Leaf,
  water: Droplets, sunlight: Sun, heat: Flame, quality: Star, care: Heart, people: Users, study: GraduationCap,
  reading: BookOpen, health: Stethoscope, home: House, building: Building2, furniture: Sofa, gift: Gift,
  package: Package, idea: Lightbulb, search: Search, setup: Settings, speed: Zap, security: Lock, mobile: Smartphone,
  computer: Monitor, growth: ChartColumn, message: MessageCircle,
};
