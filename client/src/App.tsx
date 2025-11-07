import axios from "axios";
import {
  createSignal,
  onMount,
  onCleanup,
  type Component,
  createEffect,
  For,
} from "solid-js";
import { effect } from "solid-js/web";
import { makeBaseUrl } from "./utils";

const App: Component = () => {
  let ref: HTMLImageElement | undefined;

  let ws = new WebSocket(
    "ws://" + import.meta.env.MODE === "development"
      ? "http://localhost:4002"
      : "https://screener.v1noid.com:4002"
  );

  ws.onopen = () => {
    console.log("Connected to WebSocket server");
  };

  ws.onclose = () => {
    console.log("Disconnected from WebSocket server");
  };

  ws.onerror = (error) => {
    console.error("WebSocket error:", error);
  };

  ws.onmessage = (event) => {
    try {
      const message = JSON.parse(event.data);
      if (message.type === "screenshot_updated" && ref) {
        const url = new URL(ref.src);
        url.searchParams.set("t", Date.now().toString());
        ref.src = url.toString();
        console.log(message.pages);
        setPages(message.pages);
      }
    } catch (error) {
      console.error("Error parsing WebSocket message:", error);
    }
  };
  onCleanup(() => {
    if (ws) {
      ws.close();
    }
  });
  console.log(import.meta.env);
  window.addEventListener("keydown", (e) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      // Send key information to server
      const keyData = {
        type: "keydown",
        key: e.key,
        code: e.code,
      };

      ws.send(JSON.stringify(keyData));
      console.log("Sent key:", e.key);
    }
  });
  window.addEventListener("mousemove", (e) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      const { left, top } = ref?.getBoundingClientRect() || { left: 0, top: 0 };

      if (e.clientX < left || e.clientY < top) return;
      const mouseData = {
        type: "mousemove",
        x: e.clientX - left,
        y: e.clientY - top,
      };
      ws.send(JSON.stringify(mouseData));
      console.log("Sent mouse move:", e.clientX, e.clientY);
    }
  });
  const [pages, setPages] = createSignal<string[]>([]);
  // setInterval(() => {
  //   axios.get("http://localhost:4001/pages").then((res) => {
  //     setPages(res.data);
  //     if (!selectedPage()) {
  //       console.log("selectedPage", pages()[0].url);
  //       setSelectedPage(pages()[0].url);
  //     }
  //   });
  // }, 200);
  const [selectedPage, setSelectedPage] = createSignal<string>("");

  return (
    <div class="bg-black h-dvh flex items-center justify-center">
      <img
        src={makeBaseUrl("/ss")}
        alt="screenshot"
        ref={ref}
        onClick={(e) => {
          const rect = ref!.getBoundingClientRect();
          console.log(rect);
          axios.post(makeBaseUrl("/mouse"), {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
          });
        }}
        class="w-[1280px] h-[720px] object-contain"
      />
      <div class="absolute top-0 left-0 w-fit h-fit">
        <select
          name="page"
          id="page"
          class="text-white mx-2 cursor-pointer"
          value={selectedPage()}
          onChange={(e) => {
            setSelectedPage(e.target.value);
            axios.post(makeBaseUrl("/switch-page"), {
              url: e.target.value,
            });
          }}
        >
          <For each={pages()}>
            {(page) => (
              <option
                value={page}
                class="text-white mx-2 cursor-pointer"
                onclick={() => {
                  setSelectedPage(page);
                  axios.post(makeBaseUrl("/switch-page"), {
                    url: page,
                  });
                }}
              >
                {page}
              </option>
            )}
          </For>
        </select>
      </div>
    </div>
  );
};

export default App;
