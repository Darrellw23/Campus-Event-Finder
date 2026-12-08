import { Link } from 'react-router-dom';

// Screen 01 — Welcome
export default function Welcome() {
  return (
    <main className="center-screen" id="main">
      <div className="welcome">
        <h1 className="welcome__title">Campus Event Finder</h1>
        <p className="welcome__lead">Discover what's happening on campus.</p>
        <div className="row row--center">
          <Link to="/login" className="btn btn--primary">Log In</Link>
          <Link to="/register" className="btn btn--secondary">Create Account</Link>
        </div>
        <p className="welcome__tagline">Find events • Save favorites • Stay connected</p>
      </div>
    </main>
  );
}
