class LoadingDots extends HTMLElement {
  connectedCallback() {
    this.classList.add("loading-dots");
    this.setAttribute("role", "status");
    if (!this.hasAttribute("aria-label")) {
      this.setAttribute("aria-label", "Carregando");
    }

    if (this.childElementCount > 0) return;

    for (let index = 0; index < 3; index++) {
      const dot = document.createElement("span");
      dot.className = "loading-dots__dot";
      dot.setAttribute("aria-hidden", "true");
      this.append(dot);
    }
  }
}

if (!customElements.get("loading-dots")) {
  customElements.define("loading-dots", LoadingDots);
}
