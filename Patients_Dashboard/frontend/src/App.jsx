import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import SignIn from './pages/SignIn';
import SignUp from './pages/SignUp';
import DashboardLayout from './layouts/DashboardLayout';
import Overview from './pages/Overview';
import Vitals from './pages/Vitals';
import Prescriptions from './pages/Prescriptions';
import LabResults from './pages/LabResults';
import Doctors from './pages/Doctors';
import Appointments from './pages/Appointments';
import Chat from './pages/Chat';
import './index.css';

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<SignIn />} />
        <Route path="/signup" element={<SignUp />} />

        {/* Protected Dashboard Routes */}
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route index element={<Navigate to="overview" replace />} />
          <Route path="overview"      element={<Overview />} />
          <Route path="vitals"        element={<Vitals />} />
          <Route path="prescriptions" element={<Prescriptions />} />
          <Route path="labs"          element={<LabResults />} />
          <Route path="doctors"       element={<Doctors />} />
          <Route path="appointments"  element={<Appointments />} />
          <Route path="chat"          element={<Chat />} />
        </Route>
      </Routes>
    </Router>
  );
}

export default App;
