import React from 'react';
import {
  OnePlaceShowcase,
  SHOWCASE_TABS,
  ShowcaseCategory,
  CategoryTabConfig,
} from './showcase/OnePlaceShowcase';

export type MagnificCategoryTab = CategoryTabConfig;
export const MAGNIFIC_CATEGORY_TABS = SHOWCASE_TABS;

interface MagnificOnePlaceProps {
  activeTab?: ShowcaseCategory;
  onSelectTab?: (tabId: string) => void;
}

export function MagnificOnePlace({
  activeTab = 'creative-suite',
  onSelectTab,
}: MagnificOnePlaceProps) {
  return (
    <OnePlaceShowcase
      initialTab={activeTab}
      onTabChange={onSelectTab}
    />
  );
}

export { OnePlaceShowcase };
export default MagnificOnePlace;
