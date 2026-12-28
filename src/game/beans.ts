import type { BeanId, BeanProfile } from './types';

export const BEAN_PROFILES: BeanProfile[] = [
  {
    id: 'blend-ra',
    name: 'Blend Robusta Arabika',
    shortName: 'Blend R/A',
    roastLabel: 'Medium Roast',
    composition: '40% Robusta · 60% Arabika',
    shortDesc: 'Seimbang manis karamel, bodi mantap, crema hazelnut tebal.',
    beanColorLight: '#5a3219',
    beanColorDark: '#361b0c',
    heartColor: '#33190d',
    bodyColor: '#6f3818',
    cremaColor: '#c57a2f',
    cremaThicknessMult: 1.18,
    tasteBias: 0,
    grindOffset: 0,
  },
  {
    id: 'robusta-full',
    name: 'Robusta Full',
    shortName: 'Robusta Full',
    roastLabel: 'Medium Roast',
    composition: '100% Robusta',
    shortDesc: 'Bodi sangat berat, cokelat hitam tegas, crema sangat tebal & gelap.',
    beanColorLight: '#472512',
    beanColorDark: '#261107',
    heartColor: '#210d06',
    bodyColor: '#4e2410',
    cremaColor: '#9e4e22',
    cremaThicknessMult: 1.55,
    tasteBias: 8,
    grindOffset: 0,
  },
  {
    id: 'arabika-full',
    name: 'Arabika Full',
    shortName: 'Arabika Full',
    roastLabel: 'Medium Roast',
    composition: '100% Arabika',
    shortDesc: 'Aroma wangi floral & buah, keasaman segar manis, crema tipis keemasan.',
    beanColorLight: '#6f4222',
    beanColorDark: '#492913',
    heartColor: '#462413',
    bodyColor: '#8d5022',
    cremaColor: '#d99e46',
    cremaThicknessMult: 0.78,
    tasteBias: -8,
    grindOffset: -0.5,
  },
];

export function getBeanProfile(id: BeanId): BeanProfile {
  return BEAN_PROFILES.find((b) => b.id === id) ?? BEAN_PROFILES[0];
}
