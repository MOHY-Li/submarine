.PHONY: dev ui app install test clean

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
		mkdir -p "$$HOME/.local/bin"; \
		install -m 755 scripts/sub "$$HOME/.local/bin/sub"; \
		echo "Installed /Applications/Submarine.app and $$HOME/.local/bin/sub"; \
	fi

test:
	cargo test --manifest-path src-tauri/Cargo.toml
	cd ui && npm run typecheck

clean:
	rm -rf src-tauri/target ui/dist
