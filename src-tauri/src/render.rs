use std::collections::HashMap;
use std::fmt::Write as _;

use comrak::nodes::{AstNode, NodeHtmlBlock, NodeValue};
use comrak::{Arena, Options, format_html, parse_document};
use serde::Serialize;

#[cfg(target_os = "windows")]
const ASSET_PREFIX: &str = "http://subasset.localhost/?p=";
#[cfg(not(target_os = "windows"))]
const ASSET_PREFIX: &str = "subasset://localhost/?p=";

#[derive(Debug, Clone, Serialize)]
pub struct MetaEntry {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TocItem {
    pub id: String,
    pub level: u8,
    pub text: String,
    pub line: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocIndexItem {
    pub kind: String,
    pub label: String,
    pub detail: String,
    pub line: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub checked: Option<bool>,
}

const MAX_INDEX_ITEMS: usize = 400;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocStats {
    pub words: usize,
    pub chars: usize,
    pub lines: usize,
    pub reading_minutes: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RenderedDoc {
    pub html: String,
    pub toc: Vec<TocItem>,
    pub index: Vec<DocIndexItem>,
    pub meta: Vec<MetaEntry>,
    pub stats: DocStats,
    pub content_hash: String,
}

pub fn fnv1a64_hex(input: &[u8]) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in input {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

pub fn scope_tag_for_dir(dir: &std::path::Path) -> Option<String> {
    let s = dir.to_string_lossy();
    if s.is_empty() {
        return None;
    }
    let full = fnv1a64_hex(s.as_bytes());
    Some(full[..8].to_string())
}

fn comrak_options() -> Options<'static> {
    let mut options = Options::default();
    options.extension.strikethrough = true;
    options.extension.table = true;
    options.extension.autolink = true;
    options.extension.tasklist = true;
    options.extension.footnotes = true;
    options.extension.math_dollars = true;
    options.extension.math_code = true;
    options.render.sourcepos = true;
    options.render.unsafe_ = true;
    options
}

pub fn parse_frontmatter(raw: &str) -> (Vec<MetaEntry>, &str, usize) {
    let normalized = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let rest = if let Some(r) = normalized.strip_prefix("---\r\n") {
        r
    } else if let Some(r) = normalized.strip_prefix("---\n") {
        r
    } else {
        return (Vec::new(), normalized, 0);
    };

    let mut offset = 0usize;
    let mut fm_lines: Vec<&str> = Vec::new();
    let mut found_end = false;

    for segment in rest.split_inclusive('\n') {
        let trimmed = segment.trim_end_matches(&['\r', '\n'][..]);
        offset += segment.len();
        if trimmed == "---" || trimmed == "..." {
            found_end = true;
            break;
        }
        fm_lines.push(trimmed);
    }

    if !found_end {
        return (Vec::new(), normalized, 0);
    }

    let mut meta: Vec<MetaEntry> = Vec::new();
    let mut i = 0;
    while i < fm_lines.len() {
        let line = fm_lines[i];
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            i += 1;
            continue;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            let key = k.trim().to_string();
            let val = v.trim();
            if val.is_empty() {
                let mut items = Vec::new();
                let mut j = i + 1;
                while j < fm_lines.len() {
                    let next = fm_lines[j].trim();
                    if let Some(item) = next.strip_prefix("- ") {
                        items.push(unquote(item.trim()));
                        j += 1;
                    } else if next.is_empty() {
                        j += 1;
                    } else {
                        break;
                    }
                }
                if !items.is_empty() {
                    meta.push(MetaEntry {
                        key,
                        value: items.join(", "),
                    });
                    i = j;
                    continue;
                }
            } else {
                let cleaned = if val.starts_with('[') && val.ends_with(']') {
                    val[1..val.len() - 1]
                        .split(',')
                        .map(|s| unquote(s.trim()))
                        .filter(|s| !s.is_empty())
                        .collect::<Vec<_>>()
                        .join(", ")
                } else {
                    unquote(val)
                };
                if !key.is_empty() && !cleaned.is_empty() {
                    meta.push(MetaEntry {
                        key,
                        value: cleaned,
                    });
                }
            }
        }
        i += 1;
    }

    let line_offset = fm_lines.len() + 2;
    let body = &rest[offset..];
    (meta, body, line_offset)
}

fn unquote(s: &str) -> String {
    if s.len() >= 2
        && ((s.starts_with('"') && s.ends_with('"')) || (s.starts_with('\'') && s.ends_with('\'')))
    {
        s[1..s.len() - 1].to_string()
    } else {
        s.to_string()
    }
}

#[cfg(test)]
pub fn render_markdown(raw: &str) -> RenderedDoc {
    render_markdown_with_scope(raw, None)
}

pub fn render_markdown_with_scope(raw: &str, scope_tag: Option<&str>) -> RenderedDoc {
    let stats = compute_stats(raw);
    let content_hash = fnv1a64_hex(raw.as_bytes());
    let (meta, body, line_offset) = parse_frontmatter(raw);

    let arena = Arena::new();
    let options = comrak_options();
    let root = parse_document(&arena, body, &options);

    let mut toc = Vec::new();
    let mut index = Vec::new();
    let mut slug_counts: HashMap<String, usize> = HashMap::new();

    transform_node(
        &arena,
        root,
        &options,
        line_offset,
        line_offset.max(1),
        scope_tag,
        &mut toc,
        &mut index,
        &mut slug_counts,
    );

    let mut raw_html = Vec::with_capacity(body.len().saturating_mul(2).max(256));
    let _ = format_html(root, &options, &mut raw_html);
    let html_str = String::from_utf8_lossy(&raw_html);
    let html = rewrite_sourcepos(&html_str, line_offset);

    RenderedDoc {
        html,
        toc,
        index,
        meta,
        stats,
        content_hash,
    }
}

#[allow(clippy::too_many_arguments)]
fn transform_node<'a>(
    arena: &'a Arena<AstNode<'a>>,
    node: &'a AstNode<'a>,
    options: &Options<'static>,
    line_offset: usize,
    parent_line: usize,
    scope_tag: Option<&str>,
    toc: &mut Vec<TocItem>,
    index: &mut Vec<DocIndexItem>,
    slug_counts: &mut HashMap<String, usize>,
) {
    let children: Vec<&'a AstNode<'a>> = node.children().collect();
    for child in children {
        let raw_line = child.data.borrow().sourcepos.start.line;
        let line = if raw_line > 0 {
            raw_line + line_offset
        } else {
            parent_line
        };
        let kind = { child.data.borrow().value.clone() };

        match kind {
            NodeValue::HtmlBlock(ref hb) => {
                if !is_safe_html(&hb.literal) {
                    let escaped = format!("<pre><code>{}</code></pre>\n", escape_html(&hb.literal));
                    child.data.borrow_mut().value = NodeValue::HtmlBlock(NodeHtmlBlock {
                        block_type: 6,
                        literal: escaped,
                    });
                } else {
                    let rewritten = rewrite_html_media_urls(&hb.literal, line, scope_tag, index);
                    if rewritten != hb.literal {
                        child.data.borrow_mut().value = NodeValue::HtmlBlock(NodeHtmlBlock {
                            block_type: hb.block_type,
                            literal: rewritten,
                        });
                    }
                }
                continue;
            }
            NodeValue::HtmlInline(ref literal) => {
                if !is_safe_html(literal) {
                    child.data.borrow_mut().value = NodeValue::Text(literal.clone());
                } else {
                    let rewritten = rewrite_html_media_urls(literal, line, scope_tag, index);
                    if rewritten != *literal {
                        child.data.borrow_mut().value = NodeValue::HtmlInline(rewritten);
                    }
                }
                continue;
            }
            NodeValue::Link(ref link) => {
                if is_unsafe_link_url(&link.url) {
                    if let NodeValue::Link(ref mut mut_link) = child.data.borrow_mut().value {
                        mut_link.url.clear();
                    }
                }
            }
            NodeValue::Image(ref img) => {
                let rewritten = rewrite_asset_url(&img.url, scope_tag);
                let alt = collect_plain_text(child);
                let alt_trimmed = alt.trim();
                if index.len() < MAX_INDEX_ITEMS {
                    let fallback = img
                        .url
                        .trim()
                        .rsplit(['/', '\\'])
                        .next()
                        .unwrap_or("图片");
                    let label = truncate_chars(
                        if alt_trimmed.is_empty() {
                            fallback
                        } else {
                            alt_trimmed
                        },
                        36,
                    );
                    index.push(DocIndexItem {
                        kind: "image".to_string(),
                        label,
                        detail: format!("L{line}"),
                        line,
                        checked: None,
                    });
                }
                let title_attr = if img.title.is_empty() {
                    String::new()
                } else {
                    format!(" title=\"{}\"", escape_attr(&img.title))
                };
                let rendered = format!(
                    "<img src=\"{}\" alt=\"{}\"{title_attr} loading=\"lazy\" decoding=\"async\" />",
                    escape_attr(&rewritten),
                    escape_attr(alt_trimmed),
                );
                let img_children: Vec<&'a AstNode<'a>> = child.children().collect();
                for c in img_children {
                    c.detach();
                }
                child.data.borrow_mut().value = NodeValue::HtmlInline(rendered);
                continue;
            }
            NodeValue::Heading(heading) => {
                transform_node(
                    arena,
                    child,
                    options,
                    line_offset,
                    line,
                    scope_tag,
                    toc,
                    index,
                    slug_counts,
                );
                let text = collect_plain_text(child).trim().to_string();
                let slug = unique_slug(&text, slug_counts);
                toc.push(TocItem {
                    id: slug.clone(),
                    level: heading.level,
                    text: text.clone(),
                    line,
                });

                let inner = render_children_html(arena, child, options);
                let level = heading.level.clamp(1, 6);
                let rendered = format!(
                    "<h{level} id=\"{slug}\" data-line=\"{line}\">{inner}<a class=\"heading-anchor\" href=\"#{slug}\" aria-hidden=\"true\">#</a></h{level}>\n",
                    slug = escape_attr(&slug),
                    inner = inner.trim(),
                );
                replace_with_html_block(child, rendered);
                continue;
            }
            NodeValue::CodeBlock(cb) => {
                let lang_raw = cb.info.split_whitespace().next().unwrap_or("").trim();
                let lang = lang_raw.to_ascii_lowercase();
                let hash = fnv1a64_hex(format!("{lang}\0{}", cb.literal).as_bytes());
                let rendered = if lang == "mermaid" {
                    if index.len() < MAX_INDEX_ITEMS {
                        index.push(DocIndexItem {
                            kind: "mermaid".to_string(),
                            label: detect_mermaid_label(&cb.literal).to_string(),
                            detail: format!("L{line}"),
                            line,
                            checked: None,
                        });
                    }
                    format!(
                        "<div class=\"mermaid-block\" data-hash=\"{hash}\" data-line=\"{line}\" data-source=\"{src}\"><div class=\"mermaid-placeholder\">Rendering Mermaid diagram…</div></div>\n",
                        src = escape_attr(cb.literal.trim()),
                    )
                } else if lang == "math" || lang == "latex" || lang == "tex" {
                    let body = cb.literal.trim();
                    format!(
                        "<div class=\"math-block\" data-hash=\"{hash}\" data-line=\"{line}\" data-math-style=\"display\" data-source=\"{src}\">{body_html}</div>\n",
                        src = escape_attr(body),
                        body_html = escape_html(body),
                    )
                } else {
                    let display_lang = if lang_raw.is_empty() { "text" } else { lang_raw };
                    let trimmed = cb.literal.strip_suffix('\n').unwrap_or(&cb.literal);
                    if index.len() < MAX_INDEX_ITEMS {
                        let code_lines = if trimmed.is_empty() {
                            0
                        } else {
                            trimmed.lines().count()
                        };
                        let preview = trimmed
                            .lines()
                            .map(str::trim)
                            .find(|l| !l.is_empty())
                            .unwrap_or(display_lang);
                        index.push(DocIndexItem {
                            kind: "code".to_string(),
                            label: truncate_chars(preview, 32),
                            detail: format!("{display_lang} · {code_lines} 行"),
                            line,
                            checked: None,
                        });
                    }
                    format!(
                        "<div class=\"code-block\" data-lang=\"{lang_attr}\" data-hash=\"{hash}\" data-line=\"{line}\">\
                         <div class=\"code-header\">\
                         <span class=\"code-lang\">{lang_label}</span>\
                         <button class=\"code-copy\" type=\"button\" aria-label=\"Copy code\">Copy</button>\
                         </div>\
                         <pre><code>{code}</code></pre>\
                         </div>\n",
                        lang_attr = escape_attr(&lang),
                        lang_label = escape_html(display_lang),
                        code = escape_html(trimmed),
                    )
                };
                replace_with_html_block(child, rendered);
                continue;
            }
            NodeValue::Math(m) => {
                let body = m.literal.trim();
                let hash = fnv1a64_hex(
                    format!("{}\0{}", if m.display_math { "D" } else { "I" }, body).as_bytes(),
                );
                let rendered = if m.display_math {
                    format!(
                        "<div class=\"math-block\" data-hash=\"{hash}\" data-line=\"{line}\" data-math-style=\"display\" data-source=\"{src}\">{body_html}</div>",
                        src = escape_attr(body),
                        body_html = escape_html(body),
                    )
                } else {
                    format!(
                        "<span class=\"math-inline\" data-hash=\"{hash}\" data-math-style=\"inline\" data-source=\"{src}\">{body_html}</span>",
                        src = escape_attr(body),
                        body_html = escape_html(body),
                    )
                };
                child.data.borrow_mut().value = NodeValue::HtmlInline(rendered);
                continue;
            }
            NodeValue::BlockQuote => {
                if let Some((callout_kind, callout_title)) = try_extract_callout(child) {
                    transform_node(
                        arena,
                        child,
                        options,
                        line_offset,
                        line,
                        scope_tag,
                        toc,
                        index,
                        slug_counts,
                    );
                    let body_html = render_children_html(arena, child, options);
                    let icon = callout_icon(&callout_kind);
                    let rendered = format!(
                        "<aside class=\"callout callout-{kind}\" data-line=\"{line}\">\
                         <div class=\"callout-title\">{icon}<span>{title}</span></div>\
                         <div class=\"callout-body\">{body_html}</div>\
                         </aside>\n",
                        kind = callout_kind,
                        title = escape_html(&callout_title),
                    );
                    replace_with_html_block(child, rendered);
                    continue;
                }
            }
            NodeValue::Table(_) => {
                if index.len() < MAX_INDEX_ITEMS {
                    let (label, detail) = summarize_table(child);
                    index.push(DocIndexItem {
                        kind: "table".to_string(),
                        label,
                        detail,
                        line,
                        checked: None,
                    });
                }
                transform_node(
                    arena,
                    child,
                    options,
                    line_offset,
                    line,
                    scope_tag,
                    toc,
                    index,
                    slug_counts,
                );
                let mut table_opts = options.clone();
                table_opts.render.sourcepos = false;
                let mut table_buf = Vec::new();
                let _ = format_html(child, &table_opts, &mut table_buf);
                let table_html = String::from_utf8_lossy(&table_buf);
                let wrapped = format!(
                    "<div class=\"table-wrap\" data-line=\"{line}\">{table_html}</div>\n"
                );
                replace_with_html_block(child, wrapped);
                continue;
            }
            NodeValue::TaskItem(sym) => {
                if index.len() < MAX_INDEX_ITEMS {
                    let text = collect_task_summary(child);
                    let label = if text.is_empty() {
                        "待办事项".to_string()
                    } else {
                        truncate_chars(&text, 40)
                    };
                    index.push(DocIndexItem {
                        kind: "task".to_string(),
                        label,
                        detail: format!("L{line}"),
                        line,
                        checked: Some(sym.is_some()),
                    });
                }
            }
            _ => {}
        }

        transform_node(
            arena,
            child,
            options,
            line_offset,
            line,
            scope_tag,
            toc,
            index,
            slug_counts,
        );
    }
}

fn replace_with_html_block<'a>(node: &'a AstNode<'a>, html: String) {
    let children: Vec<&'a AstNode<'a>> = node.children().collect();
    for c in children {
        c.detach();
    }
    node.data.borrow_mut().value = NodeValue::HtmlBlock(NodeHtmlBlock {
        block_type: 6,
        literal: html,
    });
}

fn render_children_html<'a>(
    arena: &'a Arena<AstNode<'a>>,
    node: &'a AstNode<'a>,
    options: &Options<'static>,
) -> String {
    let wrapper = arena.alloc(
        comrak::nodes::Ast::new(
            NodeValue::Document,
            comrak::nodes::LineColumn { line: 1, column: 1 },
        )
        .into(),
    );
    let children: Vec<&'a AstNode<'a>> = node.children().collect();
    for c in children {
        c.detach();
        wrapper.append(c);
    }
    let mut buf = Vec::new();
    let _ = format_html(wrapper, options, &mut buf);
    String::from_utf8_lossy(&buf).into_owned()
}

fn try_extract_callout<'a>(blockquote: &'a AstNode<'a>) -> Option<(String, String)> {
    let first_para = blockquote.first_child()?;
    if !matches!(first_para.data.borrow().value, NodeValue::Paragraph) {
        return None;
    }
    let first_inline = first_para.first_child()?;
    let text = match &first_inline.data.borrow().value {
        NodeValue::Text(t) => t.clone(),
        _ => return None,
    };

    let trimmed = text.trim_start();
    if !trimmed.starts_with("[!") {
        return None;
    }
    let close = trimmed.find(']')?;
    let raw_type = &trimmed[2..close];
    let kind = match raw_type.to_ascii_lowercase().as_str() {
        "note" | "info" => "note",
        "tip" | "hint" => "tip",
        "important" => "important",
        "warning" | "caution" | "attention" => "warning",
        "danger" | "error" => "danger",
        "quote" => "quote",
        _ => return None,
    };

    let after_marker = &trimmed[close + 1..];
    let (custom_title, remaining_in_text) = match after_marker.split_once('\n') {
        Some((title_part, rest)) => (title_part.trim().to_string(), rest.to_string()),
        None => (after_marker.trim().to_string(), String::new()),
    };

    let title = if custom_title.is_empty() {
        let mut chars = raw_type.to_ascii_lowercase().chars().collect::<Vec<_>>();
        if let Some(first) = chars.first_mut() {
            *first = first.to_ascii_uppercase();
        }
        chars.into_iter().collect()
    } else {
        custom_title
    };

    if remaining_in_text.is_empty() {
        let next = first_inline.next_sibling();
        first_inline.detach();
        if let Some(n) = next {
            if matches!(
                n.data.borrow().value,
                NodeValue::SoftBreak | NodeValue::LineBreak
            ) {
                n.detach();
            }
        }
        if first_para.first_child().is_none() {
            first_para.detach();
        }
    } else {
        first_inline.data.borrow_mut().value = NodeValue::Text(remaining_in_text);
    }

    Some((kind.to_string(), title))
}

fn callout_icon(kind: &str) -> &'static str {
    match kind {
        "tip" => r#"<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 12h4M6.5 14h3M8 2a4 4 0 0 0-2.3 7.3c.5.4.8 1 .8 1.7h3c0-.7.3-1.3.8-1.7A4 4 0 0 0 8 2Z"/></svg>"#,
        "important" => r#"<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2 9.8 6l4.2.5-3.1 2.9.8 4.1L8 11.4 4.3 13.5l.8-4.1L2 6.5 6.2 6 8 2Z"/></svg>"#,
        "warning" => r#"<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.3 14 13H2L8 2.3ZM8 6.5v3M8 11.4h.01"/></svg>"#,
        "danger" => r#"<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 5v3.5M8 11h.01"/></svg>"#,
        "quote" => r#"<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6H4v3h2.5v2.5H3.5M12.5 6H10v3h2.5v2.5H9.5"/></svg>"#,
        _ => r#"<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 7v4M8 5h.01"/></svg>"#,
    }
}

fn collect_plain_text<'a>(node: &'a AstNode<'a>) -> String {
    let mut out = String::new();
    for child in node.descendants() {
        match &child.data.borrow().value {
            NodeValue::Text(t) => out.push_str(t),
            NodeValue::Code(c) => out.push_str(&c.literal),
            NodeValue::SoftBreak | NodeValue::LineBreak => out.push(' '),
            _ => {}
        }
    }
    out
}

fn collect_task_summary<'a>(task_node: &'a AstNode<'a>) -> String {
    if let Some(first) = task_node.first_child() {
        return collect_plain_text(first).trim().to_string();
    }
    collect_plain_text(task_node).trim().to_string()
}

fn truncate_chars(s: &str, max_chars: usize) -> String {
    let trimmed = s.trim();
    let mut chars = trimmed.chars();
    let mut out = String::new();
    for _ in 0..max_chars {
        match chars.next() {
            Some(ch) => out.push(ch),
            None => return out,
        }
    }
    if chars.next().is_some() {
        out.push('…');
    }
    out
}

fn detect_mermaid_label(src: &str) -> &'static str {
    let first = src
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty() && !l.starts_with("%%"))
        .unwrap_or("")
        .to_ascii_lowercase();
    if first.starts_with("flowchart") || first.starts_with("graph") {
        "流程图"
    } else if first.starts_with("sequencediagram") {
        "时序图"
    } else if first.starts_with("classdiagram") {
        "类图"
    } else if first.starts_with("statediagram") {
        "状态图"
    } else if first.starts_with("erdiagram") {
        "ER 图"
    } else if first.starts_with("gantt") {
        "甘特图"
    } else if first.starts_with("mindmap") {
        "思维导图"
    } else if first.starts_with("pie") {
        "饼图"
    } else if first.starts_with("timeline") {
        "时间线"
    } else {
        "Mermaid 图表"
    }
}

fn summarize_table<'a>(table: &'a AstNode<'a>) -> (String, String) {
    let mut headers: Vec<String> = Vec::new();
    let mut cols = 0usize;
    let mut data_rows = 0usize;
    for row in table.children() {
        if let NodeValue::TableRow(is_header) = row.data.borrow().value {
            if is_header {
                for cell in row.children() {
                    cols += 1;
                    if headers.len() < 3 {
                        let txt = collect_plain_text(cell).trim().to_string();
                        if !txt.is_empty() {
                            headers.push(txt);
                        }
                    }
                }
            } else {
                data_rows += 1;
                if cols == 0 {
                    cols = row.children().count();
                }
            }
        }
    }
    let label = if headers.is_empty() {
        "数据表".to_string()
    } else {
        truncate_chars(&headers.join(" · "), 30)
    };
    (label, format!("{data_rows} 行 × {cols} 列"))
}

fn unique_slug(text: &str, counts: &mut HashMap<String, usize>) -> String {
    let mut base = String::new();
    let mut prev_dash = false;
    for ch in text.chars() {
        if ch.is_alphanumeric() {
            for lower in ch.to_lowercase() {
                base.push(lower);
            }
            prev_dash = false;
        } else if (ch.is_whitespace() || ch == '-' || ch == '_') && !base.is_empty() && !prev_dash {
            base.push('-');
            prev_dash = true;
        }
    }
    let base = base.trim_matches('-').to_string();
    let base = if base.is_empty() {
        "section".to_string()
    } else {
        base
    };

    let entry = counts.entry(base.clone()).or_insert(0);
    *entry += 1;
    if *entry == 1 {
        base
    } else {
        format!("{base}-{}", *entry)
    }
}

fn rewrite_asset_url(url: &str, scope_tag: Option<&str>) -> String {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    if trimmed.is_empty()
        || lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("data:")
        || lower.starts_with("//")
        || lower.starts_with('#')
        || lower.starts_with("subasset:")
    {
        return url.to_string();
    }
    let without_frag = trimmed.split('#').next().unwrap_or(trimmed);
    let local_raw = without_frag.split('?').next().unwrap_or(without_frag).trim();
    if local_raw.is_empty() {
        return url.to_string();
    }
    let local_path = if local_raw.len() >= 7 && local_raw[..7].eq_ignore_ascii_case("file://") {
        let rest = &local_raw[7..];
        let decoded = percent_decode(rest);
        // Handle Windows file:///C:/path -> C:/path
        let b = decoded.as_bytes();
        if b.len() >= 3 && b[0] == b'/' && b[1].is_ascii_alphabetic() && b[2] == b':' {
            decoded[1..].to_string()
        } else {
            decoded
        }
    } else {
        local_raw.to_string()
    };
    let normalized = local_path.replace('\\', "/");
    let encoded = percent_encode(&normalized);
    if let Some(tag) = scope_tag.filter(|t| !t.is_empty()) {
        format!("{ASSET_PREFIX}{encoded}&d={tag}")
    } else {
        format!("{ASSET_PREFIX}{encoded}")
    }
}

fn unescape_html_attr(s: &str) -> String {
    if !s.contains('&') {
        return s.to_string();
    }
    s.replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}

fn rewrite_srcset(value: &str, scope_tag: Option<&str>) -> String {
    let trimmed = value.trim();
    if trimmed.to_ascii_lowercase().starts_with("data:") {
        return value.to_string();
    }
    let mut parts = Vec::new();
    for candidate in value.split(',') {
        let c = candidate.trim();
        if c.is_empty() {
            continue;
        }
        let mut split = c.splitn(2, char::is_whitespace);
        let url = split.next().unwrap_or("");
        let rest = split.next().map(str::trim).unwrap_or("");
        let rewritten = rewrite_asset_url(url, scope_tag);
        if rest.is_empty() {
            parts.push(rewritten);
        } else {
            parts.push(format!("{rewritten} {rest}"));
        }
    }
    parts.join(", ")
}

fn is_media_tag_name(name: &str) -> bool {
    name.eq_ignore_ascii_case("img")
        || name.eq_ignore_ascii_case("source")
        || name.eq_ignore_ascii_case("video")
        || name.eq_ignore_ascii_case("audio")
}

fn find_tag_end(bytes: &[u8], start: usize) -> Option<usize> {
    let mut i = start;
    let mut quote: Option<u8> = None;
    while i < bytes.len() {
        let b = bytes[i];
        match quote {
            Some(q) => {
                if b == q {
                    quote = None;
                }
            }
            None => match b {
                b'"' | b'\'' => quote = Some(b),
                b'>' => return Some(i),
                _ => {}
            },
        }
        i += 1;
    }
    None
}

fn rewrite_html_media_urls(
    html: &str,
    base_line: usize,
    scope_tag: Option<&str>,
    index: &mut Vec<DocIndexItem>,
) -> String {
    if !html.contains('<') {
        return html.to_string();
    }
    let bytes = html.as_bytes();
    let mut out = String::with_capacity(html.len() + 32);
    let mut pos = 0usize;

    while pos < bytes.len() {
        let Some(rel_lt) = html[pos..].find('<') else {
            out.push_str(&html[pos..]);
            break;
        };
        let lt = pos + rel_lt;
        out.push_str(&html[pos..lt]);

        // Skip HTML comments verbatim so commented-out tags are never rewritten or indexed.
        if html[lt..].starts_with("<!--") {
            if let Some(end_rel) = html[lt + 4..].find("-->") {
                let end = lt + 4 + end_rel + 3;
                out.push_str(&html[lt..end]);
                pos = end;
            } else {
                out.push_str(&html[lt..]);
                break;
            }
            continue;
        }

        let name_start = lt + 1;
        let mut name_end = name_start;
        while name_end < bytes.len() && bytes[name_end].is_ascii_alphanumeric() {
            name_end += 1;
        }
        let tag_name = &html[name_start..name_end];
        let valid_boundary = name_end < bytes.len()
            && (bytes[name_end].is_ascii_whitespace()
                || bytes[name_end] == b'/'
                || bytes[name_end] == b'>');

        if !valid_boundary || !is_media_tag_name(tag_name) {
            out.push('<');
            pos = lt + 1;
            continue;
        }

        let Some(gt) = find_tag_end(bytes, name_end) else {
            out.push_str(&html[lt..]);
            break;
        };

        let is_img = tag_name.eq_ignore_ascii_case("img");
        let mut rewritten_tag = String::with_capacity(gt - lt + 64);
        rewritten_tag.push_str(&html[lt..name_end]);

        let mut img_alt: Option<String> = None;
        let mut img_local_src: Option<String> = None;
        let mut has_data_line = false;

        let mut i = name_end;
        while i < gt {
            // Preserve whitespace and stray slashes cleanly.
            let ws_start = i;
            while i < gt && (bytes[i].is_ascii_whitespace() || bytes[i] == b'/') {
                i += 1;
            }
            rewritten_tag.push_str(&html[ws_start..i]);
            if i >= gt {
                break;
            }

            let attr_start = i;
            while i < gt
                && !bytes[i].is_ascii_whitespace()
                && bytes[i] != b'='
                && bytes[i] != b'/'
                && bytes[i] != b'>'
            {
                i += 1;
            }
            let attr_name = &html[attr_start..i];
            if attr_name.eq_ignore_ascii_case("data-line") {
                has_data_line = true;
            }
            rewritten_tag.push_str(attr_name);

            let eq_ws_start = i;
            while i < gt && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            if i >= gt || bytes[i] != b'=' {
                rewritten_tag.push_str(&html[eq_ws_start..i]);
                continue;
            }
            // Consume '=' and whitespace after '='.
            i += 1;
            while i < gt && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            let val_raw_start = i;
            let (raw_val, quote_char) = if i < gt && (bytes[i] == b'"' || bytes[i] == b'\'') {
                let q = bytes[i];
                i += 1;
                let v_start = i;
                while i < gt && bytes[i] != q {
                    i += 1;
                }
                let v_end = i;
                if i < gt && bytes[i] == q {
                    i += 1;
                }
                (&html[v_start..v_end], Some(q as char))
            } else {
                let v_start = i;
                while i < gt && !bytes[i].is_ascii_whitespace() && bytes[i] != b'>' {
                    i += 1;
                }
                (&html[v_start..i], None)
            };

            let unescaped = unescape_html_attr(raw_val);
            if attr_name.eq_ignore_ascii_case("alt") && is_img {
                img_alt = Some(unescaped.trim().to_string());
                rewritten_tag.push_str(&html[eq_ws_start..i]);
            } else if attr_name.eq_ignore_ascii_case("src")
                || attr_name.eq_ignore_ascii_case("poster")
            {
                let rewritten = rewrite_asset_url(&unescaped, scope_tag);
                if rewritten != unescaped {
                    if is_img && attr_name.eq_ignore_ascii_case("src") {
                        img_local_src = Some(unescaped.clone());
                    }
                    let q = quote_char.unwrap_or('"');
                    rewritten_tag.push('=');
                    rewritten_tag.push(q);
                    rewritten_tag.push_str(&escape_attr(&rewritten));
                    rewritten_tag.push(q);
                } else {
                    rewritten_tag.push_str(&html[eq_ws_start..val_raw_start]);
                    rewritten_tag.push_str(&html[val_raw_start..i]);
                }
            } else if attr_name.eq_ignore_ascii_case("srcset") {
                let rewritten = rewrite_srcset(&unescaped, scope_tag);
                if rewritten != unescaped {
                    let q = quote_char.unwrap_or('"');
                    rewritten_tag.push('=');
                    rewritten_tag.push(q);
                    rewritten_tag.push_str(&escape_attr(&rewritten));
                    rewritten_tag.push(q);
                } else {
                    rewritten_tag.push_str(&html[eq_ws_start..i]);
                }
            } else {
                rewritten_tag.push_str(&html[eq_ws_start..i]);
            }
        }

        if let Some(src_path) = img_local_src {
            let line_delta = html[..lt].bytes().filter(|&b| b == b'\n').count();
            let img_line = base_line + line_delta;
            if !has_data_line {
                // Insert data-line before any trailing self-closing '/' so index jumps land directly on the image.
                let trimmed_len = rewritten_tag.trim_end().len();
                let is_self_closing = rewritten_tag[..trimmed_len].ends_with('/');
                if is_self_closing {
                    let slash_idx = trimmed_len - 1;
                    rewritten_tag.insert_str(slash_idx, &format!(" data-line=\"{img_line}\" "));
                } else {
                    let _ = write!(rewritten_tag, " data-line=\"{img_line}\"");
                }
            }
            if index.len() < MAX_INDEX_ITEMS {
                let fallback = src_path
                    .trim()
                    .rsplit(['/', '\\'])
                    .next()
                    .unwrap_or("图片");
                let label_src = img_alt
                    .as_deref()
                    .filter(|a| !a.is_empty())
                    .unwrap_or(fallback);
                index.push(DocIndexItem {
                    kind: "image".to_string(),
                    label: truncate_chars(label_src, 36),
                    detail: format!("L{img_line}"),
                    line: img_line,
                    checked: None,
                });
            }
        }

        rewritten_tag.push('>');
        out.push_str(&rewritten_tag);
        pos = gt + 1;
    }

    out
}

pub fn percent_encode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = String::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let b = bytes[i];
        if b == b'%'
            && i + 2 < bytes.len()
            && bytes[i + 1].is_ascii_hexdigit()
            && bytes[i + 2].is_ascii_hexdigit()
        {
            out.push('%');
            out.push(bytes[i + 1] as char);
            out.push(bytes[i + 2] as char);
            i += 3;
            continue;
        }
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~' | b'/') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
        i += 1;
    }
    out
}

pub fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h), Some(l)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((h << 4) | l);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn is_unsafe_link_url(url: &str) -> bool {
    let compact: String = url
        .chars()
        .filter(|c| !c.is_ascii_control() && !c.is_ascii_whitespace())
        .map(|c| c.to_ascii_lowercase())
        .collect();
    compact.starts_with("javascript:")
        || compact.starts_with("vbscript:")
        || compact.starts_with("data:text/html")
}

fn is_safe_html(html: &str) -> bool {
    let lower = html.to_ascii_lowercase();
    let forbidden = [
        "<script",
        "</script",
        "<iframe",
        "<object",
        "<embed",
        "<form",
        "<style",
        "<meta",
        "<link",
        "<base",
        "javascript:",
        "vbscript:",
        "srcdoc=",
    ];
    if forbidden.iter().any(|f| lower.contains(f)) {
        return false;
    }
    // Check inline event handler attributes (on*=) strictly inside HTML tag attribute zones
    // so normal prose like `<p>one = 1</p>` or URL query `?on=1` never gets falsely escaped.
    let bytes = lower.as_bytes();
    let mut pos = 0usize;
    while pos < bytes.len() {
        let Some(rel_lt) = lower[pos..].find('<') else {
            break;
        };
        let lt = pos + rel_lt;
        if lower[lt..].starts_with("<!--") {
            if let Some(end_rel) = lower[lt + 4..].find("-->") {
                pos = lt + 4 + end_rel + 3;
                continue;
            }
            break;
        }
        let mut i = lt + 1;
        while i < bytes.len() && (bytes[i].is_ascii_alphanumeric() || bytes[i] == b'!' || bytes[i] == b'-') {
            i += 1;
        }
        let gt = find_tag_end(bytes, i).unwrap_or(bytes.len());
        while i < gt {
            while i < gt && (bytes[i].is_ascii_whitespace() || bytes[i] == b'/') {
                i += 1;
            }
            if i >= gt {
                break;
            }
            let attr_start = i;
            while i < gt
                && !bytes[i].is_ascii_whitespace()
                && bytes[i] != b'='
                && bytes[i] != b'/'
                && bytes[i] != b'>'
            {
                i += 1;
            }
            let attr_name = &lower[attr_start..i];
            while i < gt && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            if i < gt && bytes[i] == b'=' {
                if attr_name.len() >= 3
                    && attr_name.starts_with("on")
                    && attr_name.as_bytes()[2..].iter().all(u8::is_ascii_alphabetic)
                {
                    return false;
                }
                i += 1;
                while i < gt && bytes[i].is_ascii_whitespace() {
                    i += 1;
                }
                if i < gt && (bytes[i] == b'"' || bytes[i] == b'\'') {
                    let q = bytes[i];
                    i += 1;
                    while i < gt && bytes[i] != q {
                        i += 1;
                    }
                    if i < gt {
                        i += 1;
                    }
                } else {
                    while i < gt && !bytes[i].is_ascii_whitespace() {
                        i += 1;
                    }
                }
            }
        }
        pos = if gt < bytes.len() { gt + 1 } else { bytes.len() };
    }
    true
}

fn rewrite_sourcepos(html: &str, line_offset: usize) -> String {
    let needle = "data-sourcepos=\"";
    let mut out = String::with_capacity(html.len());
    let mut rest = html;
    while let Some(idx) = rest.find(needle) {
        out.push_str(&rest[..idx]);
        let after = &rest[idx + needle.len()..];
        if let Some(end_quote) = after.find('"') {
            let spec = &after[..end_quote];
            if let Some((start_line_str, _)) = spec.split_once(':') {
                if let Ok(line) = start_line_str.parse::<usize>() {
                    let _ = write!(out, "data-line=\"{}\"", line + line_offset);
                    rest = &after[end_quote + 1..];
                    continue;
                }
            }
            out.push_str(needle);
            out.push_str(spec);
            out.push('"');
            rest = &after[end_quote + 1..];
        } else {
            out.push_str(needle);
            rest = after;
        }
    }
    out.push_str(rest);
    out
}

fn escape_html(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            _ => out.push(ch),
        }
    }
    out
}

fn escape_attr(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

fn compute_stats(raw: &str) -> DocStats {
    if raw.is_empty() {
        return DocStats {
            words: 0,
            chars: 0,
            lines: 0,
            reading_minutes: 0,
        };
    }

    let mut lines = 1usize;
    let mut chars = 0usize;
    let mut cjk = 0usize;
    let mut latin_words = 0usize;
    let mut in_word = false;
    let mut ended_with_newline = false;

    for ch in raw.chars() {
        if ch == '\n' {
            lines += 1;
            ended_with_newline = true;
            in_word = false;
            continue;
        }
        ended_with_newline = false;
        if !ch.is_whitespace() {
            chars += 1;
        }
        if is_cjk(ch) {
            cjk += 1;
            in_word = false;
        } else if ch.is_alphanumeric() || ch == '_' || ch == '\'' {
            if !in_word {
                latin_words += 1;
                in_word = true;
            }
        } else {
            in_word = false;
        }
    }
    if ended_with_newline {
        lines -= 1;
    }

    let words = cjk + latin_words;
    let mins = ((cjk as f64 / 350.0) + (latin_words as f64 / 220.0)).ceil() as usize;
    DocStats {
        words,
        chars,
        lines,
        reading_minutes: mins.max(usize::from(words > 0)),
    }
}

fn is_cjk(ch: char) -> bool {
    matches!(
        ch as u32,
        0x4E00..=0x9FFF
            | 0x3400..=0x4DBF
            | 0x20000..=0x2A6DF
            | 0x3040..=0x30FF
            | 0xAC00..=0xD7AF
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_frontmatter_and_preserves_line_offset() {
        let md = "---\ntitle: 潜水艇\ntags: [rust, markdown]\n---\n\n# 第一章\n\n正文。\n";
        let doc = render_markdown(md);
        assert_eq!(doc.meta.len(), 2);
        assert_eq!(doc.meta[0].value, "潜水艇");
        assert_eq!(doc.toc[0].line, 6);
        assert!(doc.html.contains("data-line=\"6\""));
    }

    #[test]
    fn converts_callout_code_math_and_mermaid() {
        let md = "> [!WARNING] 注意事项\n> 这是一条提醒\n\n```rust\nfn main() {}\n```\n\n```mermaid\ngraph LR\n  A --> B\n```\n\n- [ ] 待完成项\n- [x] 已完成项\n\n行内 $E=mc^2$\n";
        let doc = render_markdown(md);
        assert!(doc.html.contains("class=\"callout callout-warning\""));
        assert!(doc.html.contains("class=\"code-block\" data-lang=\"rust\""));
        assert!(doc.html.contains("class=\"mermaid-block\""));
        assert!(doc.html.contains("class=\"math-inline\""));
        assert!(doc.index.iter().any(|x| x.kind == "code" && x.detail.contains("rust")));
        assert!(doc.index.iter().any(|x| x.kind == "mermaid" && x.label == "流程图"));
        assert!(doc.index.iter().any(|x| x.kind == "task" && x.checked == Some(false)));
        assert!(doc.index.iter().any(|x| x.kind == "task" && x.checked == Some(true)));
    }

    #[test]
    fn neutralizes_script_and_event_handlers() {
        let md = "<script>alert(1)</script>\n\n<img src=\"x\" onerror=\"alert(2)\">\n\n[bad](  JaVaScRiPt:alert(3))\n\n[good](https://example.com)\n\n<details><summary>Safe</summary>ok</details>\n";
        let doc = render_markdown(md);
        assert!(!doc.html.contains("<script>"));
        assert!(!doc.html.contains("<img src=\"x\""));
        assert!(!doc.html.to_ascii_lowercase().contains("javascript:"));
        assert!(doc.html.contains("https://example.com"));
        assert!(doc.html.contains("<details><summary>Safe</summary>ok</details>"));
    }

    #[test]
    fn single_pass_compute_stats_matches_line_and_word_counts() {
        assert_eq!(compute_stats("").lines, 0);
        assert_eq!(compute_stats("\n").lines, 1);
        let s = compute_stats("潜水艇 hello_world\r\nsecond line\n");
        assert_eq!(s.lines, 2);
        assert_eq!(s.words, 6); // 3 CJK + hello_world + second + line
        assert_eq!(s.reading_minutes, 1);
    }

    #[test]
    fn rewrites_relative_images_to_subasset_protocol() {
        let md = "![diagram](<./img/a b.png>)\n\n![encoded](./img/c%20d.png)\n\n| A | B |\n|---|---|\n| 1 | 2 |\n";
        let doc = render_markdown(md);
        assert!(doc.html.contains(&format!("{ASSET_PREFIX}./img/a%20b.png")));
        assert!(doc.html.contains(&format!("{ASSET_PREFIX}./img/c%20d.png")));
        assert!(doc.html.contains("loading=\"lazy\" decoding=\"async\""));
        assert!(doc.html.contains("class=\"table-wrap\""));
        assert!(!doc.html.contains("<td data-line="));
    }

    #[test]
    fn rewrites_raw_html_media_urls_and_local_fragments() {
        let md = "<div align=\"center\">\n\
            <!-- <img src=\"./docs/assets/commented.png\" alt=\"Commented\" /> -->\n\
            <img src=\"./docs/assets/preview-abyss.png\" alt=\"深海预览\" width=\"100%\" />\n\
            <img src=\"./docs/assets/logo.svg#gh-dark-mode-only\" alt=\"Logo\" />\n\
            <img src=\"https://img.shields.io/badge/test-ok-green\" alt=\"Badge\" />\n\
            <picture><source srcset=\"./img/a.png 1x, ./img/a@2x.png 2x\" /></picture>\n\
            </div>\n\n\
            Inline <img src='./assets/inline pic.png' alt='Inline' /> image.\n";
        let doc = render_markdown_with_scope(md, Some("deadbeef"));
        assert!(doc.html.contains("<!-- <img src=\"./docs/assets/commented.png\" alt=\"Commented\" /> -->"));
        assert!(doc.html.contains(&format!(
            "src=\"{ASSET_PREFIX}./docs/assets/preview-abyss.png&amp;d=deadbeef\""
        )));
        assert!(doc.html.contains("data-line=\"3\""));
        assert!(doc.html.contains(&format!("src=\"{ASSET_PREFIX}./docs/assets/logo.svg&amp;d=deadbeef\"")));
        assert!(doc.html.contains("src=\"https://img.shields.io/badge/test-ok-green\""));
        assert!(doc.html.contains(&format!(
            "srcset=\"{ASSET_PREFIX}./img/a.png&amp;d=deadbeef 1x, {ASSET_PREFIX}./img/a%402x.png&amp;d=deadbeef 2x\""
        )));
        assert!(doc.html.contains(&format!("src='{ASSET_PREFIX}./assets/inline%20pic.png&amp;d=deadbeef'")));
        let img_labels: Vec<&str> = doc
            .index
            .iter()
            .filter(|i| i.kind == "image")
            .map(|i| i.label.as_str())
            .collect();
        assert_eq!(img_labels, vec!["深海预览", "Logo", "Inline"]);
    }

    #[test]
    fn html_sanitizer_blocks_event_handlers_without_false_positives_in_prose() {
        assert!(is_safe_html("<p>Check one = 1 and only = true</p>"));
        assert!(is_safe_html("<a href=\"https://example.com/?on=1&only=2\">link</a>"));
        assert!(!is_safe_html("<img src=\"x\" onerror=\"alert(1)\" />"));
        assert!(!is_safe_html("<div ONCLICK = 'evil()'>x</div>"));
        assert!(!is_safe_html("<svg/onload=alert(1)>"));
    }

    fn gen_long_text(target_bytes: usize) -> String {
        let mut s = String::with_capacity(target_bytes + 1024);
        s.push_str("---\ntitle: 长文本性能压测\ntags: [perf, benchmark]\n---\n\n# 长文本性能测试文档\n\n");
        let mut sec = 0usize;
        while s.len() < target_bytes {
            sec += 1;
            s.push_str(&format!(
                "## 第 {sec} 节 · 深海航行与排印系统\n\n\
                 潜水艇在处理大规模技术文档时，需要同时保证解析吞吐量、增量更新效率与滚动帧率。这是一段包含 `inline_code`、**加粗强调**、*斜体* 与 [参考链接](https://example.com/{sec}) 的中英文混排测试文本，用于检验 AST 遍历和 HTML 输出是否存在非线性衰减。\n\n\
                 - 要点一：Rust `comrak` 零拷贝 Arena 解析与源码行号映射。\n\
                 - 要点二：前端增量 DOM 调度与视口懒增强，避免阻塞主线程。\n\
                 - 要点三：在大规模段落下的排版渲染与滚动定位一致性。\n\n\
                 > [!NOTE] 节 {sec} 摘录\n> 保持单遍线性扫描，避免二次复杂度放大。\n\n"
            ));
        }
        s
    }

    fn gen_multi_table(tables: usize, rows: usize) -> String {
        let mut s = String::with_capacity(tables * rows * 96);
        s.push_str("# 多表格性能压测\n\n");
        for t in 1..=tables {
            s.push_str(&format!("## 数据表 {t}\n\n"));
            s.push_str("| 编号 | 模块 | 状态 | 延迟(ms) | 吞吐 | 内存 | 负责人 | 备注 |\n");
            s.push_str("|---|---|---|---:|---:|---:|---|---|\n");
            for r in 1..=rows {
                s.push_str(&format!(
                    "| T{t}-R{r} | `engine::stage_{r}` | OK | {lat}.4 | {tp} MB/s | {mem} MB | team-{t} | 稳定运行第 {r} 轮 |\n",
                    lat = (t + r) % 40,
                    tp = 120 + (r % 80),
                    mem = 32 + (r % 64),
                ));
            }
            s.push('\n');
        }
        s
    }

    fn gen_multi_image(count: usize) -> String {
        let mut s = String::with_capacity(count * 120);
        s.push_str("# 多图加载压测\n\n");
        for i in 1..=count {
            if i % 10 == 1 {
                s.push_str(&format!("## 图集分组 {}\n\n", (i / 10) + 1));
            }
            s.push_str(&format!(
                "第 {i} 张示例配图说明，测试相对路径转写与懒加载属性：\n\n![示例图 {i}](<./assets/sample image {i}.png>)\n\n"
            ));
        }
        s
    }

    fn bench_median_ms(md: &str, runs: usize) -> (f64, RenderedDoc) {
        let mut times = Vec::with_capacity(runs);
        let mut last = None;
        for _ in 0..runs {
            let t0 = std::time::Instant::now();
            let doc = render_markdown(md);
            times.push(t0.elapsed().as_secs_f64() * 1000.0);
            last = Some(doc);
        }
        times.sort_by(|a, b| a.total_cmp(b));
        (times[times.len() / 2], last.unwrap())
    }

    #[test]
    #[ignore]
    fn perf_benchmark_suite() {
        // Warmup
        let _ = render_markdown(&gen_long_text(4096));

        println!("\n=== 1. Long Text Scaling ===");
        for kb in [10usize, 50, 200, 500, 1000] {
            let md = gen_long_text(kb * 1024);
            let actual_kb = md.len() as f64 / 1024.0;
            let (ms, doc) = bench_median_ms(&md, 5);
            let line_attrs = doc.html.matches("data-line=\"").count();
            let throughput = (md.len() as f64 / (1024.0 * 1024.0)) / (ms / 1000.0);
            println!(
                "  {:>6.1} KB ({:>5} lines) -> {:>7.2} ms | {:>6.1} MB/s | {:>5.1} us/KB | HTML {:>6.1} KB | data-line: {}",
                actual_kb,
                doc.stats.lines,
                ms,
                throughput,
                (ms * 1000.0) / actual_kb,
                doc.html.len() as f64 / 1024.0,
                line_attrs,
            );
        }

        println!("\n=== 2. Multi-Table Scaling (30 rows x 8 cols = 240 cells/table) ===");
        for tables in [10usize, 50, 100] {
            let md = gen_multi_table(tables, 30);
            let (ms, doc) = bench_median_ms(&md, 5);
            let line_attrs = doc.html.matches("data-line=\"").count();
            let cells = tables * 30 * 8;
            println!(
                "  {:>3} tables ({:>5} cells, {:>5.1} KB) -> {:>7.2} ms | {:>5.2} ms/table | HTML {:>6.1} KB | data-line: {}",
                tables,
                cells,
                md.len() as f64 / 1024.0,
                ms,
                ms / tables as f64,
                doc.html.len() as f64 / 1024.0,
                line_attrs,
            );
        }

        println!("\n=== 3. Multi-Image Scaling ===");
        for imgs in [20usize, 100, 300] {
            let md = gen_multi_image(imgs);
            let (ms, doc) = bench_median_ms(&md, 5);
            let lazy_count = doc.html.matches("loading=\"lazy\"").count();
            println!(
                "  {:>3} images ({:>5.1} KB) -> {:>6.2} ms | {:>5.1} us/img | HTML {:>5.1} KB | lazy imgs: {}",
                imgs,
                md.len() as f64 / 1024.0,
                ms,
                (ms * 1000.0) / imgs as f64,
                doc.html.len() as f64 / 1024.0,
                lazy_count,
            );
        }
    }
}
