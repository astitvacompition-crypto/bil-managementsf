import { Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import Dashboard from './pages/Dashboard'
import Scanner from './pages/Scanner'
import Documents from './pages/Documents'
import Bills from './pages/Bills'
import Calculators from './pages/Calculators'
import Finance from './pages/Finance'
import Inventory from './pages/Inventory'
import Contacts from './pages/Contacts'
import Tasks from './pages/Tasks'
import Reports from './pages/Reports'
import Backup from './pages/Backup'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="scanner" element={<Scanner />} />
        <Route path="documents" element={<Documents />} />
        <Route path="bills" element={<Bills />} />
        <Route path="calculator" element={<Calculators />} />
        <Route path="finance" element={<Finance />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="contacts" element={<Contacts />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="reports" element={<Reports />} />
        <Route path="backup" element={<Backup />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
