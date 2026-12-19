import { Shell } from './components/Shell';
import { ExportScreen } from './screens/ExportScreen';
import { ImportScreen } from './screens/ImportScreen';
import { IndexingScreen } from './screens/IndexingScreen';
import { LoginScreen } from './screens/LoginScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { ScriptScreen } from './screens/ScriptScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StyleScreen } from './screens/StyleScreen';
import type { ComponentType } from 'react';
import { useStore, type Screen } from './state/store';

const SCREENS: Record<Screen, ComponentType> = {
  import: ImportScreen,
  indexing: IndexingScreen,
  script: ScriptScreen,
  review: ReviewScreen,
  style: StyleScreen,
  export: ExportScreen,
  settings: SettingsScreen,
};

export function App() {
  const { s } = useStore();
  if (!s.account.loggedIn) return <LoginScreen />;
  const Current = SCREENS[s.screen];
  return (
    <Shell>
      <Current key={s.screen} />
    </Shell>
  );
}
