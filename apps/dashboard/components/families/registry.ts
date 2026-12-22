// The layout families of the new engine. Their text limits live with the other
// templates in packages/templates/registry.json.
import type { ComponentType } from 'react';
import { FramedProduct, PhotoHero, PricePlate, ShapeWindow, SpecGrid } from './photo';
import type { FamilyProps } from './parts';

type Entry = { Component: ComponentType<FamilyProps>; requiredProps: string[] };

export const FAMILY_REGISTRY: Record<string, Entry> = {
  photo_hero: { Component: PhotoHero, requiredProps: ['imageUrl', 'headline'] },
  framed_product: { Component: FramedProduct, requiredProps: ['imageUrl', 'headline'] },
  shape_window: { Component: ShapeWindow, requiredProps: ['imageUrl', 'headline'] },
  price_plate: { Component: PricePlate, requiredProps: ['imageUrl', 'headline', 'price'] },
  spec_grid: { Component: SpecGrid, requiredProps: ['imageUrl', 'headline', 'points'] },
};
