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

interface PageInfo {
  index: number;
  url: string;
}

const App: Component = () => {
  let ref: HTMLImageElement | undefined;
  const [pages, setPages] = createSignal<PageInfo[]>([]);
  const [selectedPageIndex, setSelectedPageIndex] = createSignal<number>(0);
  const [newPageUrl, setNewPageUrl] = createSignal<string>("");

  // Poll for pages and update screenshot every 300ms
  let pollInterval: ReturnType<typeof setInterval> | undefined;

  const pollPagesAndScreenshot = async () => {
    try {
      // Fetch pages
      const pagesRes = await axios.get(makeBaseUrl("/pages"));
      const pageInfos = pagesRes.data as PageInfo[];
      if (
        !pages().length ||
        pageInfos.some((page, i, arr) => page.url !== pages()?.[i]?.url)
      ) {
        console.log("first");
        console.log(pageInfos, pages());
        setPages(pageInfos);
      }

      // Update screenshot by refreshing the image
      if (ref) {
        const url = new URL(ref.src);
        url.searchParams.set("t", Date.now().toString());
        ref.src = url.toString();
      }
    } catch (error) {
      console.error("Error polling pages:", error);
    }
  };

  onMount(() => {
    // Start polling
    pollInterval = setInterval(pollPagesAndScreenshot, 300);
    // Initial poll
    pollPagesAndScreenshot();
  });

  onCleanup(() => {
    if (pollInterval) {
      clearInterval(pollInterval);
    }
  });

  window.addEventListener("keydown", (e) => {
    // Send key information to server via API
    axios
      .post(makeBaseUrl("/keydown"), {
        key: e.key,
        code: e.code,
      })
      .catch((error) => {
        console.error("Error sending keydown:", error);
      });
  });

  window.addEventListener("mousemove", (e) => {
    const { left, top } = ref?.getBoundingClientRect() || { left: 0, top: 0 };

    if (e.clientX < left || e.clientY < top) return;

    // Send mouse move to server via API
    axios
      .post(makeBaseUrl("/mousemove"), {
        x: e.clientX - left,
        y: e.clientY - top,
      })
      .catch((error) => {
        console.error("Error sending mousemove:", error);
      });
  });

  window.addEventListener("wheel", (e) => {
    // Only scroll if mouse is over the image
    if (!ref) return;
    const rect = ref.getBoundingClientRect();
    const mouseX = e.clientX;
    const mouseY = e.clientY;

    if (
      mouseX >= rect.left &&
      mouseX <= rect.right &&
      mouseY >= rect.top &&
      mouseY <= rect.bottom
    ) {
      // Send scroll event to server via API
      axios
        .post(makeBaseUrl("/scroll"), {
          deltaX: e.deltaX,
          deltaY: e.deltaY,
        })
        .catch((error) => {
          console.error("Error sending scroll:", error);
        });
    }
  });

  return (
    <div class="bg-black h-dvh flex items-center justify-center">
      <img
        src={makeBaseUrl("/ss")}
        alt="screenshot"
        ref={ref}
        onClick={async (e) => {
          const rect = ref!.getBoundingClientRect();
          console.log(rect);

          // Call /ss to get the screenshot and send click coordinates
          try {
            await axios.post(makeBaseUrl("/mouse"), {
              x: e.clientX - rect.left,
              y: e.clientY - rect.top,
            });

            // Refresh the screenshot after click
            const url = new URL(ref!.src);
            url.searchParams.set("t", Date.now().toString());
            ref!.src = url.toString();
          } catch (error) {
            console.error("Error clicking screenshot:", error);
          }
        }}
        class="w-[1280px] h-[720px] object-contain"
      />
      <div class="absolute top-0 left-0 w-fit h-fit flex gap-2 items-center flex-wrap">
        <button
          onClick={async () => {
            try {
              await axios.post(makeBaseUrl("/go-back"));
              // Refresh screenshot after going back
              if (ref) {
                const url = new URL(ref.src);
                url.searchParams.set("t", Date.now().toString());
                ref.src = url.toString();
              }
            } catch (error) {
              console.error("Error going back:", error);
            }
          }}
          class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 cursor-pointer"
        >
          Go Back
        </button>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const url = newPageUrl().trim();
            if (!url) return;

            try {
              // Add http:// if no protocol is specified
              const fullUrl =
                url.startsWith("http://") || url.startsWith("https://")
                  ? url
                  : `https://${url}`;

              const response = await axios.post(makeBaseUrl("/open-page"), {
                url: fullUrl,
              });

              // Update selected index to the newly opened page
              if (response.data.success && response.data.index !== undefined) {
                setSelectedPageIndex(response.data.index);
              }

              // Clear input and refresh screenshot
              setNewPageUrl("");
              if (ref) {
                const imgUrl = new URL(ref.src);
                imgUrl.searchParams.set("t", Date.now().toString());
                ref.src = imgUrl.toString();
              }
            } catch (error) {
              console.error("Error opening new page:", error);
            }
          }}
          class="flex gap-2 items-center"
        >
          <input
            type="text"
            placeholder="Enter URL..."
            value={newPageUrl()}
            onInput={(e) => setNewPageUrl(e.currentTarget.value)}
            class="px-3 py-2 bg-gray-800 text-white rounded border border-gray-600 focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            class="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 cursor-pointer"
          >
            Open
          </button>
        </form>
        <select
          name="page"
          id="page"
          class="text-white mx-2 cursor-pointer"
          value={selectedPageIndex()}
          onchange={(e) => {
            console.log(e);
            const index = parseInt(e.target.value);
            setSelectedPageIndex(index);
            axios.post(makeBaseUrl("/switch-page"), {
              index: index,
            });
          }}
        >
          <For each={pages()}>
            {(page) => (
              <option value={page.index} class="text-white mx-2 cursor-pointer">
                [{page.index}] {page.url}
              </option>
            )}
          </For>
        </select>
      </div>
    </div>
  );
};

export default App;
