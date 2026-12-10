import App from './App.jsx';
import { GuviSessionProvider } from './GuviSession.jsx';
import './GuviCommand.css';

// Both / and the old /guvi URL use the same original FRAUD-X command centre.
// The GLB scene, crystal selection and palette transitions stay inside App.jsx.
export default function GuviRoute() {
  return <GuviSessionProvider><App /></GuviSessionProvider>;
}
