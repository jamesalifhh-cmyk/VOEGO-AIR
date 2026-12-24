import githubExtension from "@github-tools/eve-extension";

export default githubExtension({
  connector: "github/voego-air",
  preset: "pr-author",
  context: {
    owner: "jamesalifhh-cmyk",
    repo: "VOEGO-AIR",
    ref: "main",
  },
  requireApproval: "auto",
});
