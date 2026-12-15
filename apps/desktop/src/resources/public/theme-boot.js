// Apply saved theme class immediately to prevent flash of wrong colors
// This runs before React hydration to ensure correct initial appearance
(() => {
	let themeType;
	try {
		themeType = localStorage.getItem("theme-type");
		document.documentElement.classList.add(
			themeType === "light" ? "light" : "dark",
		);
	} catch (_e) {
		document.documentElement.classList.add("dark");
	}
})();

// Independent of the renderer bundle. Keep the current hash on a manual retry.
const reload = document.getElementById("boot-reload");
if (reload) {
	if (navigator.language.startsWith("ru")) reload.textContent = "Перезагрузить";
	reload.addEventListener("click", () => window.location.reload());
	window.setTimeout(() => {
		reload.hidden = false;
	}, 15000);
}
