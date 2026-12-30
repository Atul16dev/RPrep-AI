import { RouterProvider } from "react-router"
import { router } from "./app.routes.jsx"
import { AuthProvider } from "./features/auth/auth.context.jsx"
import { InterviewProvider } from "./features/interview/interview.context.jsx"
import ErrorBoundary from "./components/ErrorBoundary.jsx"
import { ToastProvider } from "./components/ToastContext.jsx"
import { FeedbackProvider } from "./features/feedback/FeedbackProvider.jsx"
import { ThemeProvider } from "./context/ThemeContext.jsx"

function App() {

  return (
    <ThemeProvider>
      <ErrorBoundary>
        <ToastProvider>
          <AuthProvider>
            <InterviewProvider>
              <FeedbackProvider>
                <RouterProvider router={router}/>
              </FeedbackProvider>
            </InterviewProvider>
          </AuthProvider>
        </ToastProvider>
      </ErrorBoundary>
    </ThemeProvider>
  )
}

export default App
