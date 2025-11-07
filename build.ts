(async function () {
  const decoder = new TextDecoder();
  const pull = Bun.spawn(["git", "pull"]);
  await pull.exited;
  console.log(decoder.decode((await pull.stdout.getReader().read()).value));
  console.log(">>> Pull complete");

  const install = Bun.spawn(["bun", "i"]);
  for await (const chunk of install.stdout) {
    console.log(decoder.decode(chunk));
  }
  const installResult = await install.stdout.getReader().read();

  if (!installResult.done)
    return console.log(decoder.decode(installResult.value));

  console.log(">>> Installation complete");

  const result = await Bun.build({
    entrypoints: ["src/index.ts"],
    outdir: "dist",
    minify: true,
    target: "bun",
    sourcemap: "linked",
    external: [
      "playwright-extra",
      "playwright-extra-plugin-stealth",
      "puppeteer-extra-plugin-stealth",
    ],
  });
  console.log(result.outputs);
  console.log(">>> Build complete");
  const deleteClient = Bun.spawn(["rm", "-rf", "dist/client"]);
  await deleteClient.exited;
  console.log(">>> Client delete complete");
  const client = Bun.spawn(["bun", "run", "build"], { cwd: "client" });

  await client.exited;

  console.log(">>> Client build complete");
  const restart = Bun.spawn(["bun", "run", "restart"]);
  await restart.exited;
  console.log(decoder.decode((await restart.stdout.getReader().read()).value));
  console.log(">>> Restart complete");
})();
