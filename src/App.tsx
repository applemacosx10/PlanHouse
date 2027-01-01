import { PlannerCanvas } from './components/scene/PlannerCanvas';
import { CatalogSidebar } from './components/ui/CatalogSidebar';
import { InspectorPanel } from './components/ui/InspectorPanel';
import { Toolbar } from './components/ui/Toolbar';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';

export function App() {
  useKeyboardShortcuts();

  return (
    <div className="app-shell">
      <Toolbar />
      <main className="workspace">
        <CatalogSidebar />
        <PlannerCanvas />
        <InspectorPanel />
      </main>
    </div>
  );
}

export default App;
