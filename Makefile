.PHONY: dev ui app install test bump release release-local clean

ui:
	cd ui && npm run build

dev:
	./ui/node_modules/.bin/tauri dev

app:
	./ui/node_modules/.bin/tauri build
	@if [ "$$(uname)" = "Darwin" ]; then codesign --force --deep --sign - src-tauri/target/release/bundle/macos/Submarine.app; fi

install: app
	@if [ "$$(uname)" = "Darwin" ]; then \
		pkill -f "Submarine.app/Contents/MacOS/submarine" 2>/dev/null || true; \
		rm -rf /Applications/Submarine.app; \
		ditto src-tauri/target/release/bundle/macos/Submarine.app /Applications/Submarine.app; \
		codesign -v --deep --strict /Applications/Submarine.app; \
		/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -u "$$(pwd)/src-tauri/target/release/bundle/macos/Submarine.app" 2>/dev/null || true; \
		rm -rf src-tauri/target/release/bundle/macos/Submarine.app; \
		/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f /Applications/Submarine.app 2>/dev/null || true; \
		mkdir -p "$$HOME/.local/bin"; \
		install -m 755 scripts/sub "$$HOME/.local/bin/sub"; \
		echo "Installed /Applications/Submarine.app and $$HOME/.local/bin/sub"; \
	fi

test:
	cargo test --manifest-path src-tauri/Cargo.toml
	cd ui && npm run typecheck

bump:
	@if [ -z "$(V)" ]; then echo "用法: make bump V=0.2.1" >&2; exit 1; fi
	./scripts/bump.sh "$(V)"

release:
	@if [ -z "$(V)" ]; then echo "用法: make release V=0.2.1" >&2; exit 1; fi
	./scripts/release.sh "$(V)"

release-local:
	./scripts/release.sh --local

clean:
	rm -rf src-tauri/target ui/dist release-dist
