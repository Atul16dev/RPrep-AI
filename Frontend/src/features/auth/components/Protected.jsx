import { Navigate } from "react-router";
import { useAuth } from "../hooks/useAuth";
import LoadingScreen from "../../../components/LoadingScreen";

const Protected = ({children}) => {
  const {initializing, user} = useAuth();

  if(initializing){
    return <LoadingScreen />
  }

  if(!user){
    return <Navigate to={"/login"} replace/>
  }

  return children
}

export default Protected