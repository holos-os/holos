// Package web serves the single-page app that is embedded in the binary.
package web

import (
	"embed"
	"io/fs"
	"net/http"
	"path"
	"strings"

	"github.com/klauspost/compress/gzhttp"
)

// dist is filled by `task build`. Its only tracked file is .gitkeep, so the
// package compiles without a web build.
//
//go:embed all:dist
var dist embed.FS

// Assets returns the built web app.
func Assets() fs.FS {
	assets, err := fs.Sub(dist, "dist")
	if err != nil {
		panic(err) // The path is a constant.
	}
	return assets
}

// Handler serves files from assets and answers every other path with
// index.html, so that the app's router can handle it. Responses are compressed,
// which is safe because none of them holds a secret.
func Handler(assets fs.FS) http.Handler {
	return gzhttp.GzipHandler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		switch {
		case strings.HasPrefix(name, "assets/"):
			// Vite puts a content hash in these names. A missing one belongs to
			// another build, and index.html would only confuse the browser.
			if !isFile(assets, name) {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		case isFile(assets, name) && !strings.HasPrefix(path.Base(name), "."):
			w.Header().Set("Cache-Control", "no-cache")
		default:
			if !isFile(assets, "index.html") {
				http.Error(w, "This build does not include the web app. Run `task build`.", http.StatusNotFound)
				return
			}
			w.Header().Set("Cache-Control", "no-cache")
			name = "index.html"
		}
		http.ServeFileFS(w, r, assets, name) //nolint:gosec // An fs.FS cannot be escaped with a path.
	}))
}

func isFile(assets fs.FS, name string) bool {
	info, err := fs.Stat(assets, name)
	return err == nil && info.Mode().IsRegular()
}
