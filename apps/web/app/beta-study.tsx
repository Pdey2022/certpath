import {LearnerDashboard} from "./components/learner-dashboard";
import {createRoot} from "react-dom/client";
import {createBrowserRouter,RouterProvider} from "react-router";
import StudyDevices from "./components/study-devices";
import {LearnerPractice} from "./components/learner-practice";
import {LearnerTimedMock} from "./components/learner-timed-mock";
import "./beta-study.css";

const router=createBrowserRouter([
  {path:"/app/home",element:<LearnerDashboard managedAccount />},
  {path:"/app/practice/live",element:<StudyDevices><LearnerPractice beta /></StudyDevices>},
  {path:"/app/mock/live",element:<StudyDevices><LearnerTimedMock /></StudyDevices>}
]);
createRoot(document.getElementById("study")!).render(<RouterProvider router={router}/>);
