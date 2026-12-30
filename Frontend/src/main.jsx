import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import "./style.scss";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { initFrontendSentry } from "./config/sentry.js";

initFrontendSentry();

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

const rootApp = googleClientId ? (
  <GoogleOAuthProvider clientId={googleClientId}>
    <App />
  </GoogleOAuthProvider>
) : (
  <App />
);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {rootApp}
  </StrictMode>,
)
