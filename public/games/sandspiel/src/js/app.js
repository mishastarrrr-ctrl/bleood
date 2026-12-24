import React from "react";
import ReactDOM from "react-dom";

import { Index } from "./components/ui";

let sizeMap = [2, 5, 10, 18, 30, 45];

ReactDOM.render(<Index />, document.getElementById("ui"));

export { sizeMap };
