import type { ComponentType } from 'react';
import { ButtonPage, TextLinkPage, ActionMenuPage } from './actions';
import { ActionCardPage, IntegrationCardPage, ConnectRowPage, SettingRowPage } from './cards';
import {
  NoticePage,
  LoadingPage,
  StatusPage,
  DesktopToastPage,
  SetupProgressPage,
} from './feedback';
import {
  InputPage,
  SearchFieldPage,
  SelectPage,
  TimePickerPage,
  CheckboxPage,
  SwitchPage,
  InlineNamePage,
} from './forms';
import { ColourPage, TextSizesPage, AvatarsPage, LogosPage, BrandPage } from './foundations';
import { TabsPage, SegmentedControlPage, FilterChipsPage } from './navigation';
import { DialogPage, TooltipPage } from './overlays';
import { IconsPage } from './icons';

interface GuidePage {
  id: string;
  title: string;
  source?: string;
  Page: ComponentType;
}

export const groups: { title: string; pages: GuidePage[] }[] = [
  {
    title: 'Foundations',
    pages: [
      { id: 'colour', title: 'Colour', source: 'theme.css', Page: ColourPage },
      { id: 'text-sizes', title: 'Text sizes', source: 'theme.css', Page: TextSizesPage },
      { id: 'icons', title: 'Icons', Page: IconsPage },
      { id: 'avatars', title: 'Avatars', source: 'bot-avatar.tsx', Page: AvatarsPage },
      {
        id: 'logos',
        title: 'ServiceLogo and FileGlyph',
        source: 'service-logo.tsx · attachment-glyph.tsx',
        Page: LogosPage,
      },
      { id: 'brand', title: 'Brand and motion', source: 'brand.tsx · motion.tsx', Page: BrandPage },
    ],
  },
  {
    title: 'Actions',
    pages: [
      { id: 'buttons', title: 'Button', source: 'button.tsx', Page: ButtonPage },
      { id: 'links', title: 'Text link', source: 'text-link.css', Page: TextLinkPage },
      { id: 'menus', title: 'ActionMenu', source: 'action-menu.tsx', Page: ActionMenuPage },
    ],
  },
  {
    title: 'Forms',
    pages: [
      {
        id: 'inputs',
        title: 'Input and Field',
        source: 'input.tsx · field.tsx · password-input.tsx',
        Page: InputPage,
      },
      { id: 'search', title: 'SearchField', source: 'search-field.tsx', Page: SearchFieldPage },
      { id: 'select', title: 'Select', source: 'select.tsx', Page: SelectPage },
      { id: 'time', title: 'TimePicker', source: 'time-picker.tsx', Page: TimePickerPage },
      { id: 'checkbox', title: 'Checkbox', source: 'checkbox.tsx', Page: CheckboxPage },
      { id: 'switch', title: 'Switch', source: 'switch.tsx', Page: SwitchPage },
      { id: 'inline-name', title: 'InlineName', source: 'inline-name.tsx', Page: InlineNamePage },
    ],
  },
  {
    title: 'Navigation',
    pages: [
      { id: 'tabs', title: 'Tabs', source: 'tabs.tsx', Page: TabsPage },
      {
        id: 'segmented',
        title: 'SegmentedControl',
        source: 'segmented-control.tsx',
        Page: SegmentedControlPage,
      },
      { id: 'filters', title: 'FilterChips', source: 'filter-chips.tsx', Page: FilterChipsPage },
    ],
  },
  {
    title: 'Overlays',
    pages: [
      { id: 'dialogs', title: 'Dialog and AlertDialog', source: 'dialog.tsx', Page: DialogPage },
      { id: 'tooltips', title: 'Tooltip', source: 'tooltip.tsx', Page: TooltipPage },
    ],
  },
  {
    title: 'Feedback',
    pages: [
      { id: 'notices', title: 'Notice', source: 'notice.tsx', Page: NoticePage },
      { id: 'loading', title: 'Loading and Skeleton', source: 'loading.tsx', Page: LoadingPage },
      {
        id: 'status',
        title: 'Status marks',
        source: 'task-mark.tsx · turn-status.tsx · bot-work.tsx · choice.tsx',
        Page: StatusPage,
      },
      {
        id: 'desktop-toast',
        title: 'Desktop toast',
        source: 'desktop-update-toast.css · desktop-update-toast.tsx',
        Page: DesktopToastPage,
      },
      {
        id: 'setup-progress',
        title: 'SetupProgress',
        source: 'setup-progress.tsx',
        Page: SetupProgressPage,
      },
    ],
  },
  {
    title: 'Cards and rows',
    pages: [
      { id: 'action-card', title: 'ActionCard', source: 'action-card.tsx', Page: ActionCardPage },
      {
        id: 'integration',
        title: 'IntegrationCard',
        source: 'integration-card.tsx',
        Page: IntegrationCardPage,
      },
      { id: 'connect-row', title: 'ConnectRow', source: 'connect-row.tsx', Page: ConnectRowPage },
      { id: 'setting-row', title: 'SettingRow', source: 'setting-row.tsx', Page: SettingRowPage },
    ],
  },
];

export const pages = groups.flatMap((group) => group.pages);
