// The layout families of the new engine. Their text limits live with the other
// templates in packages/templates/registry.json.
import type { ComponentType } from 'react';
import { CircleWindow, FramedProduct, Magazine, PhotoHero, PricePlate, ScreenFrame, ShapeWindow, SpecGrid, SplitPanel } from './photo';
import { CarouselBody, CarouselCover, CarouselEnd } from './carousel';
import { BigNumber, Checklist, Comparison, MythFact, NewsCard, QuoteCard, TypeLed } from './type';
import { Bands, Chat, FrontPage, MythStrike, NumberPoster, PhotoTrio, Poster, Speech, Strips, Ticket, Tiles, Versus } from './poster';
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
  poster: family(Poster),
  number_poster: family(NumberPoster, 'number', 'source'),
  versus: family(Versus, 'leftTitle', 'rightTitle', 'left', 'right'),
  myth_strike: family(MythStrike, 'support'),
  bands: family(Bands, 'points'),
  speech: family(Speech, 'attribution'),
  chat: family(Chat, 'support'),
  photo_trio: family(PhotoTrio, 'imageUrl', 'gallery'),
  ticket: family(Ticket),
  tiles: family(Tiles, 'imageUrl'),
  strips: family(Strips, 'imageUrl'),
  front_page: family(FrontPage, 'source'),
};
