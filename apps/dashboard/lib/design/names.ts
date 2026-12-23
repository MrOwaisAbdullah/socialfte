// What people call the layouts and backgrounds. The code names never reach the screen.
import { formatName } from '@/lib/platforms';

const LAYOUTS: Record<string, string> = {
  photo_hero: 'Full photo', framed_product: 'Framed photo', shape_window: 'Photo in an arch', circle_window: 'Photo in a circle', split_panel: 'Photo beside words',
  magazine: 'Photo above words', price_plate: 'Price', spec_grid: 'What is included', screen_frame: 'Screenshot', type_led: 'Large words', big_number: 'One big number',
  myth_fact: 'Myth and fact', checklist: 'Checklist', comparison: 'Comparison', news_card: 'News', quote_card: 'Customer quote',
  carousel_cover: 'Carousel', carousel_body: 'Carousel', carousel_end: 'Carousel',
  poster: 'Poster', number_poster: 'Number on a panel', versus: 'Two sides', myth_strike: 'Myth crossed out', bands: 'Steps in bands', speech: 'Speech bubble',
  chat: 'Question and answer', photo_trio: 'Three photos', ticket: 'Offer ticket', tiles: 'Tiles', strips: 'Photo with strips', front_page: 'Front page',
};
export const layoutName = (id: string) => LAYOUTS[id] ?? formatName(id);

const SURFACE_NAMES: Record<string, string> = {
  light: 'Light', tint: 'Soft tint', sand: 'Warm tint', brand: 'Main colour', deep: 'Deep main colour', dark: 'Dark', accent: 'Accent colour', bold: 'Second colour',
};
export const surfaceName = (id: string) => SURFACE_NAMES[id] ?? id;
