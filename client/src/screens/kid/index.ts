// Public surface of the kid screens — App.tsx imports from here.

export { LoginScreen, PinPad } from './LoginScreen';
export type { LoginScreenProps, PinPadProps } from './LoginScreen';

export { StarterPickerModal, needsOnboarding } from './StarterPickerModal';
export type { StarterPickerModalProps } from './StarterPickerModal';

export { HomeScreen } from './HomeScreen';
export type { HomeScreenProps } from './HomeScreen';

export { JobBoardScreen } from './JobBoardScreen';
export type { JobBoardScreenProps } from './JobBoardScreen';

export { ChoreDetailModal } from './ChoreDetailModal';
export type { ChoreDetailModalProps } from './ChoreDetailModal';

export { SecretCodeModal } from './SecretCodeModal';
export type { SecretCodeModalProps } from './SecretCodeModal';

export { StoreAndGachaScreen } from './StoreAndGachaScreen';
export { RemindersScreen, RemindersCard } from './RemindersScreen';
export type { StoreAndGachaScreenProps } from './StoreAndGachaScreen';

export { ClosetAndPetsScreen } from './ClosetAndPetsScreen';
export type { ClosetAndPetsScreenProps } from './ClosetAndPetsScreen';

export { PetChatModal } from './PetChatModal';
export type { PetChatModalProps } from './PetChatModal';

// Primitive re-exports so other lanes can stay inside the design system.
export {
  Avatar,
  Button,
  Card,
  Celebration,
  Chip,
  ConfettiBurst,
  EmptyState,
  Glyph,
  MuteButton,
  OfflineChip,
  PetThumb,
  PetView,
  Pill,
  ProgressBar,
  SectionTitle,
  Segmented,
  Sheet,
  TierBadge,
  ToastStack,
  Toggle
} from './ui';
