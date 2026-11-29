import { renderToString } from "preact-render-to-string";
import { Article } from "./article/Article";

export function render() {
  return renderToString(<Article />);
}
