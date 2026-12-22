// The layout families of the new engine. Their text limits live with the other
// templates in packages/templates/registry.json.
import type { ComponentType } from 'react';
import { CircleWindow, FramedProduct, Magazine, PhotoHero, PricePlate, ScreenFrame, ShapeWindow, SpecGrid, SplitPanel } from './photo';
import { BigNumber, CarouselBody, CarouselCover, CarouselEnd, Checklist, Comparison, MythFact, NewsCard, QuoteCard, TypeLed } from './type';
import type { FamilyProps } from './parts';

type Entry = { Component: ComponentType<FamilyProps>; requiredProps: string[] };
const family = (Component: ComponentType<FamilyProps>, ...requiredProps: string[]): Entry => ({
  Component,
  requiredProps: ['headline', ...requiredProps],
});

export const FAMILY_REGISTRY: Record<string, Entry> = {
  photo_hero: family(PhotoHero, 'imageUrl'),
  framed_product: family(FramedProduct, 'imageUrl'),
  shape_window: family(ShapeWindow, 'imageUrl'),
  circle_window: family(CircleWindow, 'imageUrl'),
  split_panel: family(SplitPanel, 'imageUrl'),
  magazine: family(Magazine, 'imageUrl'),
  price_plate: family(PricePlate, 'imageUrl', 'price'),
  spec_grid: family(SpecGrid, 'imageUrl', 'points'),
  screen_frame: family(ScreenFrame, 'imageUrl'),
  type_led: family(TypeLed),
  big_number: family(BigNumber, 'number', 'source'),
  myth_fact: family(MythFact, 'support'),
  checklist: family(Checklist, 'points'),
  comparison: family(Comparison, 'leftTitle', 'rightTitle', 'left', 'right'),
  news_card: family(NewsCard, 'source'),
  quote_card: family(QuoteCard, 'attribution'),
  carousel_cover: family(CarouselCover),
  carousel_body: family(CarouselBody),
  carousel_end: family(CarouselEnd, 'cta'),
};
