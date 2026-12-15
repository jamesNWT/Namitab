import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	// Consult https://svelte.dev/docs/kit/integrations
	// for more information about preprocessors
	preprocess: vitePreprocess(),

	// Tests read `$derived` values before and after an `await` to assert reactivity; the compiler
	// can't see the `await`, so it flags each read as capturing only the initial value.
	// `onwarn` rather than `compilerOptions.warningFilter`: vite-plugin-svelte doesn't pass
	// compilerOptions when compiling `.svelte.ts` modules, so warningFilter never sees these.
	onwarn: (warning, defaultHandler) => {
		const isTest = /\.svelte\.(test|spec)\.[jt]s$/.test(warning.filename ?? '');
		if (isTest && warning.code === 'state_referenced_locally') return;
		defaultHandler(warning);
	},

	kit: {
		// not index.html: that would collide with the prerendered `/` page
		adapter: adapter({ fallback: '200.html' })
	}
};

export default config;
