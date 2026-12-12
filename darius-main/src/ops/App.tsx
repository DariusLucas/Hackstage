import { Route, Routes } from "react-router-dom";
import { OpsShell } from "./shell/OpsShell";
export default function OpsApp(){return <Routes><Route path="/*" element={<OpsShell/>}/></Routes>}
