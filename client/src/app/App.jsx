import { RouterProvider } from 'react-router-dom';
import { AuthProvider } from '../features/auth/context/AuthContext.jsx';
import { router } from './router.jsx';

export function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}

export default App;
