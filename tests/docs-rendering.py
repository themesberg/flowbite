"""Check HTML/Markdown output and watch rebuilds in an isolated Hugo project."""

from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen


COMPONENTS = ['accordion', 'alerts', 'avatar', 'badge', 'banner', 'bottom-navigation', 'breadcrumb', 'buttons', 'button-group', 'card', 'carousel', 'chat-bubble', 'clipboard', 'datepicker', 'device-mockups', 'drawer', 'dropdowns', 'footer', 'forms', 'gallery', 'indicators', 'jumbotron', 'kbd', 'list-group', 'mega-menu', 'modal', 'navbar', 'pagination', 'popover', 'progress', 'rating', 'sidebar', 'skeleton', 'speed-dial', 'spinner', 'stepper', 'tables', 'tabs', 'timeline', 'toast', 'tooltips', 'typography', 'qr-code', 'video']

FORMS = ['input-field', 'file-input', 'search-input', 'number-input', 'phone-input', 'select', 'textarea', 'timepicker', 'checkbox', 'radio', 'toggle', 'range', 'floating-label']

TYPOGRAPHY = ['headings', 'paragraphs', 'blockquote', 'images', 'lists', 'links', 'text', 'hr']
PLUGINS = ['wysiwyg', 'charts', 'datatables']

class PageText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.text = []

    def handle_data(self, data):
        self.text.append(data)


def normalize_text(text):
    return ' '.join(text.translate(str.maketrans({'’': "'", '‘': "'", '“': '"', '”': '"'})).split())


class CodeBlocks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.blocks = []
        self.current = None

    def handle_starttag(self, tag, attrs):
        if tag == 'code' and 'data-language' in dict(attrs):
            self.current = ''

    def handle_endtag(self, tag):
        if tag == 'code' and self.current is not None:
            self.blocks.append(self.current.strip())
            self.current = None

    def handle_data(self, data):
        if self.current is not None:
            self.current += data


class ButtonGroups(HTMLParser):
    def __init__(self):
        super().__init__()
        self.groups = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('role') == 'group':
            self.groups.append({'attrs': attrs, 'controls': []})
        elif tag in ['button', 'a']:
            self.groups[-1]['controls'].append(attrs)


def check_output(project, output):
    config = (project / 'config.yml').read_text()
    version = re.search(r'^\s*current_version:\s*(\S+)', config, re.M).group(1)
    homepage = re.search(r'^\s*homepage:\s*"([^"]+)"', config, re.M).group(1)
    for path in output.rglob('index.md'):
        markdown = path.read_text()
        assert not re.search(r'\{\{[<%]', markdown), path
        assert not re.search(r"""\bsrc=["']https?://(?:www\.)?flowbite\.com/docs/images/""", markdown), path
    for slug in ['ui-sdk', 'mcp-ui', 'react']:
        html = (output / f'getting-started/{slug}/index.html').read_text()
        assert not re.search(r'\{\{(?:<|&lt;)|(?:>|&gt;)\}\}|\ufffd', html), slug
        source = (project / f'content/getting-started/{slug}.md').read_text()
        parser = CodeBlocks()
        parser.feed(html)
        for code in re.findall(r'\{\{< code .*?>\}\}(.*?)\{\{< /code >\}\}', source, re.S):
            code = code.replace('{{< param homepage >}}', homepage)
            code = code.replace('{{< current_version >}}', version)
            assert code.strip() in parser.blocks, (slug, 'Incomplete code block', code[:60])
        markdown = (output / f'getting-started/{slug}/index.md').read_text()
        assert not re.search(r'\{\{[<%]', markdown), slug
    for route in [f'components/{slug}' for slug in COMPONENTS] + [f'forms/{slug}' for slug in FORMS] + [f'typography/{slug}' for slug in TYPOGRAPHY] + [f'plugins/{slug}' for slug in PLUGINS]:
        slug = route.rsplit('/', 1)[-1]
        html = (output / f'{route}/index.html').read_text()
        assert not re.search(r'\{\{(?:<|&lt;)|(?:>|&gt;)\}\}|\ufffd', html), slug
        source = (project / f'content/{route}.md').read_text()
        parser = CodeBlocks()
        parser.feed(html)
        for code in re.findall(r'\{\{< code .*?>\}\}(.*?)\{\{< /code >\}\}', source, re.S):
            code = code.replace('{{< param homepage >}}', homepage)
            code = code.replace('{{< current_version >}}', version)
            assert code.strip() in parser.blocks, (slug, 'Incomplete code block', code[:60])
        assert 'Add <code>@layer ui-sdk;</code> before the Tailwind import' in html, slug
        visible = PageText()
        visible.feed(html)
        text = normalize_text(''.join(visible.text))
        integration = source.split('## UI SDK integration', 1)[1].split('\n## ', 1)[0]
        integration = re.sub(r'\{\{< code .*?\{\{< /code >\}\}', '', integration, flags=re.S)
        for paragraph in integration.strip().split('\n\n'):
            expected = re.sub(r'\[([^]]+)\]\([^)]*\)', r'\1', paragraph).replace('`', '')
            assert normalize_text(expected) in text, (slug, 'Damaged integration paragraph', expected[:80], text[text.find('Select the UI SDK'):text.find('Select the UI SDK') + 240])
    sdk = (output / 'getting-started/ui-sdk/index.html').read_text()
    assert 'Introduction\n' in sdk
    assert 'to set up Tailwind CSS and Flowbite before continuing.' in sdk
    for section, slugs in [('components', COMPONENTS), ('forms', FORMS)]:
        for slug in slugs:
            path = f'/docs/{section}/{slug}/'
            assert re.search(rf'href="(?:http://(?:localhost|127\.0\.0\.1):1416)?{path}" class="text-fg-brand hover:underline"', sdk), slug
    mcp = (output / 'getting-started/mcp-ui/index.html').read_text()
    for text in ['Install dependencies using NPM', 'Run a local development server',
                 'This command will run', 'Web component', 'Finally, register the widget',
                 'Customize theming']:
        assert text in mcp, text
    assert 'Host your MCP app' not in mcp

    changelog = (output / 'getting-started/changelog/index.html').read_text()
    versions = re.findall(r'^### (v[^\n]+)', (project / 'content/getting-started/changelog.md').read_text(), re.M)
    assert changelog.count('class="docs-release-entry"') == len(versions)
    assert 'id="TableOfContents"' not in changelog
    assert '>Latest</span>' in changelog
    for version in versions:
        assert f'>{version}</a>' in changelog, version

    dropdowns = (output / 'components/dropdowns/index.html').read_text()
    assert dropdowns.count('data-agentic-component="dropdowns"') == 27
    assert dropdowns.count('>UI SDK</button>') == 27
    assert dropdowns.count('id="example-ai-actions"') == 1
    assert re.findall(r'data-ai-action="([^"]+)"', dropdowns) == ['claude', 'codex', 'antigravity', 'grok-bot', 'copy']
    # Count attributes on the cards, excluding the selectors in the startup script.
    for marker in ('data-preview-initial', 'data-preview-skeleton', 'data-component-loader', 'data-example-ai'):
        assert dropdowns.count(' ' + marker) == 27, marker
    for card in dropdowns.split(' data-preview-initial')[1:]:
        assert card.index('data-example-ai') < card.index('docs-preview-devices') < card.index('data-toggle-dark') < card.index('toggle-agents')
    parser = CodeBlocks()
    parser.feed(dropdowns)
    source = (project / 'content/components/dropdowns.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla dropdown markup'
    markdown = (output / 'components/dropdowns/index.md').read_text()
    for example in (project / 'assets/agentic/dropdowns').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteDropdown', 'flowbiteDatepicker', 'initDropdownNavigation', 'initDropdowns', 'initDatepickers', 'initCollapses']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown

    footer = (output / 'components/footer/index.html').read_text()
    assert footer.count('data-agentic-component="footer"') == 5
    assert footer.count('>UI SDK</button>') == 5
    for component, count in [('footer', 2), ('navbar', 12)]:
        page = (output / f'components/{component}/index.html').read_text()
        # Both the iframe's escaped srcdoc and the UI SDK template use local logos.
        assert page.count('data-flowbite-logo src=&#34;/docs/images/logo.svg&#34;') == count
        assert page.count('data-flowbite-logo src="/docs/images/logo.svg"') == count
        assert 'data-flowbite-logo' not in (output / f'components/{component}/index.md').read_text()
    markdown = (output / 'components/footer/index.md').read_text()
    for example in (project / 'assets/agentic/footer').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    assert 'flowbiteFooter' in markdown and "import '@ui-sdk/web/button';" in markdown
    assert 'initAccordions' not in markdown

    forms = (output / 'components/forms/index.html').read_text()
    assert forms.count('data-agentic-component="forms"') == 15
    assert forms.count('>UI SDK</button>') == 15
    markdown = (output / 'components/forms/index.md').read_text()
    for example in (project / 'assets/agentic/forms').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    assert 'flowbiteForm' in markdown and 'setChecked' in markdown
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(forms)
    source = (project / 'content/components/forms.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla form markup'

    inputs = (output / 'forms/input-field/index.html').read_text()
    assert inputs.count('data-agentic-component="input-field"') == 8
    assert inputs.count('>UI SDK</button>') == 8
    markdown = (output / 'forms/input-field/index.md').read_text()
    for example in (project / 'assets/agentic/input-field').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteForm', 'flowbiteDropdown', 'setValue', 'setChecked', 'initDropdowns']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(inputs)
    source = (project / 'content/forms/input-field.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla input field markup'

    for slug in FORMS[1:]:
        page = (output / f'forms/{slug}/index.html').read_text()
        source = (project / f'content/forms/{slug}.md').read_text()
        markup = re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S)
        assert page.count(f'data-agentic-component="{slug}"') == len(markup), slug
        assert page.count('>UI SDK</button>') == len(markup), slug
        parser = CodeBlocks()
        parser.feed(page)
        for example in markup:
            assert example.strip() in parser.blocks, (slug, 'Incomplete vanilla markup')
        markdown = (output / f'forms/{slug}/index.md').read_text()
        for asset in (project / f'assets/agentic/{slug}').glob('*.html'):
            assert asset.read_text().strip() in markdown, (slug, asset.name)
        assert 'flowbiteForm' in markdown and 'initAccordions' not in markdown, slug

    gallery = (output / 'components/gallery/index.html').read_text()
    assert gallery.count('data-agentic-component="gallery"') == 7
    assert gallery.count('>UI SDK</button>') == 7
    markdown = (output / 'components/gallery/index.md').read_text()
    for example in (project / 'assets/agentic/gallery').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteGalleryImage', 'setupGalleryFilters', 'initCarousels', "import '@ui-sdk/web/carousel';", "import '@ui-sdk/web/toggle';"]:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(gallery)
    source = (project / 'content/components/gallery.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla gallery markup'

    indicators = (output / 'components/indicators/index.html').read_text()
    assert indicators.count('data-agentic-component="indicators"') == 9
    assert indicators.count('>UI SDK</button>') == 9
    markdown = (output / 'components/indicators/index.md').read_text()
    for example in (project / 'assets/agentic/indicators').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteIndicator', "import '@ui-sdk/web/button';", 'flowbite-indicator-description']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(indicators)
    source = (project / 'content/components/indicators.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla indicator markup'

    jumbotron = (output / 'components/jumbotron/index.html').read_text()
    assert jumbotron.count('data-agentic-component="jumbotron"') == 6
    assert jumbotron.count('>UI SDK</button>') == 6
    markdown = (output / 'components/jumbotron/index.md').read_text()
    for example in (project / 'assets/agentic/jumbotron').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteJumbotron', 'flowbiteForm', "import '@ui-sdk/web/button';", 'flowbite-jumbotron-description']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(jumbotron)
    source = (project / 'content/components/jumbotron.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla jumbotron markup'

    kbd = (output / 'components/kbd/index.html').read_text()
    assert kbd.count('data-agentic-component="kbd"') == 7
    assert kbd.count('>UI SDK</button>') == 7
    markdown = (output / 'components/kbd/index.md').read_text()
    for example in (project / 'assets/agentic/kbd').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteKbd', 'flowbite-kbd-label', 'flowbite-kbd-description']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(kbd)
    source = (project / 'content/components/kbd.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla KBD markup'

    groups = (output / 'components/list-group/index.html').read_text()
    assert groups.count('data-agentic-component="list-group"') == 7
    assert groups.count('>UI SDK</button>') == 7
    markdown = (output / 'components/list-group/index.md').read_text()
    for example in (project / 'assets/agentic/list-group').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteListGroup', "import '@ui-sdk/web/button';", "import '@ui-sdk/web/tooltip';", 'initTooltips', 'data-list-group-included']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(groups)
    source = (project / 'content/components/list-group.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla list group markup'

    mega = (output / 'components/mega-menu/index.html').read_text()
    assert mega.count('data-agentic-component="mega-menu"') == 5
    assert mega.count('>UI SDK</button>') == 5
    markdown = (output / 'components/mega-menu/index.md').read_text()
    for example in (project / 'assets/agentic/mega-menu').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteMegaMenu', 'setNavigationOpen', 'activate', 'initCollapses', 'initDropdowns']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(mega)
    source = (project / 'content/components/mega-menu.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla mega menu markup'

    sidebar = (output / 'components/sidebar/index.html').read_text()
    assert sidebar.count('data-agentic-component="sidebar"') == 7
    assert sidebar.count('>UI SDK</button>') == 7
    markdown = (output / 'components/sidebar/index.md').read_text()
    for example in (project / 'assets/agentic/sidebar').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteSidebar', 'setMenuOpen', 'initDrawers', 'initCollapses', 'initDropdowns', 'initDismisses']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(sidebar)
    source = (project / 'content/components/sidebar.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla sidebar markup'

    speed_dial = (output / 'components/speed-dial/index.html').read_text()
    assert speed_dial.count('data-agentic-component="speed-dial"') == 14
    assert speed_dial.count('>UI SDK</button>') == 14
    markdown = (output / 'components/speed-dial/index.md').read_text()
    for example in (project / 'assets/agentic/speed-dial').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteSpeedDial', 'data-speed-dial-action', "kind: 'flowbite-speed-dial'", 'initDials', 'initTooltips']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(speed_dial)
    source = (project / 'content/components/speed-dial.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla speed dial markup'

    for component, count, keywords in [
        ('typography', 5, ['flowbiteTypography', 'data-typography-block', 'activate']),
        ('qr-code', 7, ['flowbiteQRCode', 'data-qr-value', 'connectQRCodes']),
        ('video', 7, ['flowbiteVideo', 'setMuted', 'setPlaybackRate']),
    ]:
        html = (output / f'components/{component}/index.html').read_text()
        assert html.count(f'data-agentic-component="{component}"') == count, component
        assert html.count('>UI SDK</button>') == count, component
        markdown = (output / f'components/{component}/index.md').read_text()
        for example in (project / f'assets/agentic/{component}').glob('*.html'):
            assert example.read_text().strip() in markdown, example.name
        for keyword in keywords:
            assert keyword in markdown, keyword
        assert 'initAccordions' not in markdown
        parser = CodeBlocks()
        parser.feed(html)
        source = (project / f'content/components/{component}.md').read_text()
        for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
            assert markup.strip() in parser.blocks, f'Incomplete vanilla {component} markup'

    tooltips = (output / 'components/tooltips/index.html').read_text()
    assert tooltips.count('data-agentic-component="tooltips"') == 6
    assert tooltips.count('>UI SDK</button>') == 6
    markdown = (output / 'components/tooltips/index.md').read_text()
    for example in (project / 'assets/agentic/tooltips').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteTooltip', "kind: 'flowbite-tooltip'", 'setOpen', 'flowbite-tooltip-content', 'aria-describedby', 'initTooltips']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(tooltips)
    source = (project / 'content/components/tooltips.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla tooltips markup'

    toast = (output / 'components/toast/index.html').read_text()
    assert toast.count('data-agentic-component="toast"') == 12
    assert toast.count('>UI SDK</button>') == 12
    markdown = (output / 'components/toast/index.md').read_text()
    for example in (project / 'assets/agentic/toast').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteToast', "kind: 'flowbite-toast'", 'data-toast-action', 'data-toast-dismiss', 'aria-valuenow', 'initDismisses']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(toast)
    source = (project / 'content/components/toast.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla toast markup'

    timeline = (output / 'components/timeline/index.html').read_text()
    assert timeline.count('data-agentic-component="timeline"') == 5
    assert timeline.count('>UI SDK</button>') == 5
    markdown = (output / 'components/timeline/index.md').read_text()
    for example in (project / 'assets/agentic/timeline').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteTimeline', "kind: 'flowbite-timeline'", 'data-timeline-item', 'dateTime', 'data-timeline-tag']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(timeline)
    source = (project / 'content/components/timeline.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla timeline markup'

    tabs = (output / 'components/tabs/index.html').read_text()
    assert tabs.count('data-agentic-component="tabs"') == 9
    assert tabs.count('>UI SDK</button>') == 9
    markdown = (output / 'components/tabs/index.md').read_text()
    for example in (project / 'assets/agentic/tabs').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['connectFlowbiteTabs', "kind: 'tabs'", 'setValue', 'valuechange', 'data-route-tabs']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(tabs)
    source = (project / 'content/components/tabs.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla tabs markup'

    tables = (output / 'components/tables/index.html').read_text()
    assert tables.count('data-agentic-component="tables"') == 21
    assert tables.count('>UI SDK</button>') == 21
    markdown = (output / 'components/tables/index.md').read_text()
    for example in (project / 'assets/agentic/tables').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteTable', 'data-table-row', "kind: 'flowbite-table'", 'setSelected', 'setQuantity', 'closeEditor']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(tables)
    source = (project / 'content/components/tables.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla table markup'

    stepper = (output / 'components/stepper/index.html').read_text()
    assert stepper.count('data-agentic-component="stepper"') == 7
    assert stepper.count('>UI SDK</button>') == 7
    markdown = (output / 'components/stepper/index.md').read_text()
    for example in (project / 'assets/agentic/stepper').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteStepper', 'data-stepper-state', "kind: 'flowbite-stepper'", 'flowbiteForm', 'stepper-terms']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(stepper)
    source = (project / 'content/components/stepper.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla stepper markup'

    spinner = (output / 'components/spinner/index.html').read_text()
    assert spinner.count('data-agentic-component="spinner"') == 7
    assert spinner.count('>UI SDK</button>') == 7
    markdown = (output / 'components/spinner/index.md').read_text()
    for example in (project / 'assets/agentic/spinner').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteSpinner', 'data-spinner-message', "kind: 'flowbite-spinner'", 'loading: true']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(spinner)
    source = (project / 'content/components/spinner.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla spinner markup'

    skeleton = (output / 'components/skeleton/index.html').read_text()
    assert skeleton.count('data-agentic-component="skeleton"') == 8
    assert skeleton.count('>UI SDK</button>') == 8
    markdown = (output / 'components/skeleton/index.md').read_text()
    for example in (project / 'assets/agentic/skeleton').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteSkeleton', 'data-skeleton-message', "kind: 'flowbite-skeleton'", 'loading: true']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(skeleton)
    source = (project / 'content/components/skeleton.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla skeleton markup'

    rating = (output / 'components/rating/index.html').read_text()
    assert rating.count('data-agentic-component="rating"') == 8
    assert rating.count('>UI SDK</button>') == 8
    markdown = (output / 'components/rating/index.md').read_text()
    for example in (project / 'assets/agentic/rating').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteRating', 'data-rating-score', '@ui-sdk/web/button', "kind: 'flowbite-rating'"]:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(rating)
    source = (project / 'content/components/rating.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla rating markup'

    progress = (output / 'components/progress/index.html').read_text()
    assert progress.count('data-agentic-component="progress"') == 5
    assert progress.count('>UI SDK</button>') == 5
    markdown = (output / 'components/progress/index.md').read_text()
    for example in (project / 'assets/agentic/progress').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['@ui-sdk/web/progress', 'ui-progress-indicator', 'ui-progress-value', "kind: 'progress'"]:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(progress)
    source = (project / 'content/components/progress.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla progress markup'

    popover = (output / 'components/popover/index.html').read_text()
    assert popover.count('data-agentic-component="popover"') == 12
    assert popover.count('>UI SDK</button>') == 12
    markdown = (output / 'components/popover/index.md').read_text()
    for example in (project / 'assets/agentic/popover').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbitePopover', 'flowbiteDropdown', 'initPopovers', 'initDropdowns']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(popover)
    source = (project / 'content/components/popover.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla popover markup'

    pagination = (output / 'components/pagination/index.html').read_text()
    assert pagination.count('data-agentic-component="pagination"') == 11
    assert pagination.count('>UI SDK</button>') == 11
    markdown = (output / 'components/pagination/index.md').read_text()
    for example in (project / 'assets/agentic/pagination').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['ui-pagination', 'initPagination', 'flowbiteForm', 'initTooltips']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(pagination)
    source = (project / 'content/components/pagination.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla pagination markup'

    navbar = (output / 'components/navbar/index.html').read_text()
    assert navbar.count('data-agentic-component="navbar"') == 12
    assert navbar.count('>UI SDK</button>') == 12
    markdown = (output / 'components/navbar/index.md').read_text()
    for example in (project / 'assets/agentic/navbar').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteNavbar', 'initCollapses', 'initDropdowns', 'data-navbar-search']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(navbar)
    source = (project / 'content/components/navbar.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        markup = markup.replace('{{< param homepage >}}', homepage)
        assert markup.strip() in parser.blocks, 'Incomplete vanilla navbar markup'

    modals = (output / 'components/modal/index.html').read_text()
    assert modals.count('data-agentic-component="modal"') == 11
    assert modals.count('>UI SDK</button>') == 11
    markdown = (output / 'components/modal/index.md').read_text()
    for example in (project / 'assets/agentic/modal').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    for integration in ['flowbiteModal', 'flowbiteForm', 'static-backdrop', 'initModals', 'setChecked']:
        assert integration in markdown, integration
    assert 'initAccordions' not in markdown
    parser = CodeBlocks()
    parser.feed(modals)
    source = (project / 'content/components/modal.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla modal markup'

    navigation = (output / 'components/bottom-navigation/index.html').read_text()
    assert navigation.count('data-agentic-markup') == 8
    assert navigation.count('>UI SDK</button>') == 8
    markdown = (output / 'components/bottom-navigation/index.md').read_text()
    for example in (project / 'assets/agentic/bottom-navigation').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    assert 'initBottomNavigation' in markdown
    assert 'initAccordions' not in markdown

    buttons = (output / 'components/buttons/index.html').read_text()
    assert buttons.count('data-agentic-component="buttons"') == 17
    assert buttons.count('>UI SDK</button>') == 17
    parser = CodeBlocks()
    parser.feed(buttons)
    source = (project / 'content/components/buttons.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla button markup'
    markdown = (output / 'components/buttons/index.md').read_text()
    for example in (project / 'assets/agentic/buttons').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    assert "import '@ui-sdk/web/button';" in markdown
    assert 'initAccordions' not in markdown
    groups = (output / 'components/button-group/index.html').read_text()
    assert groups.count('data-agentic-component="button-group"') == 13
    assert groups.count('>UI SDK</button>') == 13
    parser = CodeBlocks()
    parser.feed(groups)
    source = (project / 'content/components/button-group.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla button group markup'
    markdown = (output / 'components/button-group/index.md').read_text()
    control_count = 0
    for example in (project / 'assets/agentic/button-group').glob('*.html'):
        markup = example.read_text()
        assert markup.strip() in markdown, example.name
        assert 'data-dropdown-toggle' not in markup and 'data-tooltip-target' not in markup
        parser = ButtonGroups()
        parser.feed(markup)
        labels = []
        for group in parser.groups:
            assert group['attrs'].get('aria-label'), example.name
            classes = group['attrs']['class'].split()
            assert '-space-x-px' not in classes and '-space-y-px' not in classes
            # Margins on display:contents hosts have no effect. Put overlap on
            # the native controls so horizontal and vertical borders stay joined.
            overlap = '-mt-px' if example.stem == 'vertical' else '-ms-px'
            for index, control in enumerate(group['controls']):
                assert (overlap in control['class'].split()) == (index > 0), (example.name, index)
                labels.append(control.get('aria-label'))
        assert labels and all(labels) and len(labels) == len(set(labels)), example.name
        control_count += len(labels)
    assert control_count == 58
    for module in ['button', 'menu', 'tooltip']:
        assert f"import '@ui-sdk/web/{module}';" in markdown
    assert 'initDropdowns' in markdown and 'initTooltips' in markdown
    assert 'initAccordions' not in markdown
    for slug in ['buttons', 'forms']:
        assert 'Requires Tailwind CSS v3.0' not in (output / f'components/{slug}/index.html').read_text()

    cards = (output / 'components/card/index.html').read_text()
    assert cards.count('data-agentic-component="card"') == 16
    assert cards.count('>UI SDK</button>') == 16
    parser = CodeBlocks()
    parser.feed(cards)
    source = (project / 'content/components/card.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        markup = markup.replace('{{< param homepage >}}', homepage)
        assert markup.strip() in parser.blocks, 'Incomplete vanilla card markup'
    markdown = (output / 'components/card/index.md').read_text()
    for example in (project / 'assets/agentic/card').glob('*.html'):
        markup = example.read_text()
        assert markup.strip() in markdown, example.name
        assert not re.search(r'data-(?:tabs|accordion|dropdown)-|data-accordion=', markup), example.name
        # A read-only adapter needs a visible root box for SDK snapshots.
        for attrs in re.findall(r'<flowbite-card\s+([^>]+)>', markup):
            assert 'contents' not in re.search(r'class="([^"]+)"', attrs)[1].split(), example.name
    for module in ['button', 'menu', 'input', 'password-input', 'checkbox', 'tabs', 'accordion']:
        assert f"import '@ui-sdk/web/{module}';" in markdown
    assert 'connectCardTabs' in markdown and 'initTabs' in markdown

    carousel = (output / 'components/carousel/index.html').read_text()
    assert carousel.count('data-agentic-component="carousel"') == 4
    assert carousel.count('>UI SDK</button>') == 4
    parser = CodeBlocks()
    parser.feed(carousel)
    source = (project / 'content/components/carousel.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla carousel markup'
    markdown = (output / 'components/carousel/index.md').read_text()
    for variant, page in [('default', 1), ('controls', 2), ('indicators', 1), ('animation', 3)]:
        markup = (project / f'assets/agentic/carousel/{variant}.html').read_text()
        assert markup.strip() in markdown, variant
        assert 'data-carousel' not in markup, variant
        assert f'default-page="{page}"' in markup, variant
        assert markup.count('<ui-carousel-item') == 5, variant
        assert ('<ui-carousel-indicator-group' in markup) == (variant in ['default', 'indicators'])
        assert ('default-playing' in markup) == (variant == 'default')
    assert "import '@ui-sdk/web/carousel';" in markdown
    assert 'initCarousels' in markdown and 'initAccordions' not in markdown

    bubbles = (output / 'components/chat-bubble/index.html').read_text()
    assert bubbles.count('data-agentic-component="chat-bubble"') == 18
    assert bubbles.count('>UI SDK</button>') == 18
    parser = CodeBlocks()
    parser.feed(bubbles)
    source = (project / 'content/components/chat-bubble.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla chat bubble markup'
    markdown = (output / 'components/chat-bubble/index.md').read_text()
    examples = list((project / 'assets/agentic/chat-bubble').glob('*.html'))
    assert len(examples) == 18
    for example in examples:
        markup = example.read_text()
        assert markup.strip() in markdown, example.name
        assert not re.search(r'data-(?:dropdown|tooltip)-', markup), example.name
        assert '<flowbite-chat-bubble-description class="contents"' in markup
        root = re.search(r'<flowbite-chat-bubble\s+([^>]+)>', markup)[1]
        assert 'flex' in re.search(r'class="([^"]+)"', root)[1].split()
        assert 'contents' not in re.search(r'class="([^"]+)"', root)[1].split()
        assert 'space-x-' not in markup, 'Wrapped controls must retain their flex gaps'
        labels = []
        for attrs in re.findall(r'<(?:button|a)\s+([^>]+)>', markup):
            label = re.search(r'aria-label="([^"]+)"', attrs)
            assert label, (example.name, 'Unnamed control')
            labels.append(label[1])
        assert len(labels) == len(set(labels)), (example.name, 'Ambiguous control names')
        if 'voice-note' in example.name:
            assert '<ui-toggle' in markup and 'group-aria-pressed:' in markup
        if 'image' in example.name or 'gallery' in example.name:
            assert 'group-focus-within:opacity-100' in markup
            assert '<ui-tooltip-content' in markup
        if not example.name.startswith('clean'):
            assert markup.count('<ui-menu-item') == 5
    assert 'flowbiteChatBubble = definePrimitive' in markdown
    for module in ['button', 'menu', 'toggle', 'tooltip']:
        assert f"import '@ui-sdk/web/{module}';" in markdown
    assert 'initDropdowns' in markdown and 'initTooltips' in markdown
    assert 'initAccordions' not in markdown

    clipboard = (output / 'components/clipboard/index.html').read_text()
    assert clipboard.count('data-agentic-component="clipboard"') == 9
    assert clipboard.count('>UI SDK</button>') == 9
    parser = CodeBlocks()
    parser.feed(clipboard)
    source = (project / 'content/components/clipboard.md').read_text()
    examples = re.findall(r'\{\{< example.*?javascript=`(.*?)` >\}\}(.*?)\{\{< /example >\}\}', source, re.S)
    assert len(examples) == 9
    for javascript, markup in examples:
        assert javascript.strip() in parser.blocks, 'Incomplete vanilla clipboard JavaScript'
        assert markup.strip() in parser.blocks, 'Incomplete vanilla clipboard markup'
    markdown = (output / 'components/clipboard/index.md').read_text()
    snippets = list((project / 'assets/agentic/clipboard').glob('*.html'))
    assert len(snippets) == 9
    for snippet in snippets:
        markup = snippet.read_text()
        assert markup.strip() in markdown, snippet.name
        assert not re.search(r'data-copy-to-clipboard-|data-tooltip-target|data-modal-', markup), snippet.name
        controls = re.findall(r'<ui-button\b[^>]*data-clipboard-target="([^"]+)"', markup)
        assert len(controls) == (3 if snippet.stem == 'api-keys' else 1)
        for target in controls:
            assert f'id="{target}"' in markup
            assert f'data-clipboard-owner="{target}"' in markup
        assert 'inline-grid items-center justify-items-center' in markup
        assert 'data-clipboard-status' in markup
    secret = (project / 'assets/agentic/clipboard/api-keys.html').read_text()
    assert secret.count('data-agent-secret') == 2
    modal = (project / 'assets/agentic/clipboard/modal.html').read_text()
    for part in ['trigger', 'close', 'content', 'backdrop', 'title']:
        assert f'<ui-dialog-{part}' in modal
    assert 'default-open' in modal
    assert 'connectClipboards(document)' in markdown
    assert 'clipboard.writeText(text)' in markdown
    assert 'flowbiteClipboard = definePrimitive' in markdown

    datepicker = (output / 'components/datepicker/index.html').read_text()
    assert datepicker.count('data-agentic-component="datepicker"') == 10
    assert datepicker.count('>UI SDK</button>') == 10
    parser = CodeBlocks()
    parser.feed(datepicker)
    source = (project / 'content/components/datepicker.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla datepicker markup'
    markdown = (output / 'components/datepicker/index.md').read_text()
    for snippet in (project / 'assets/agentic/datepicker').glob('*.html'):
        markup = snippet.read_text()
        assert markup.strip() in markdown, snippet.name
        if snippet.stem != 'time':
            assert '<flowbite-datepicker class="contents"' in markup
            assert re.search(r'<(?:input|div)\b[^>]*\s(?:datepicker|inline-datepicker|date-rangepicker)(?:[\s=>]|-)', markup), snippet.name
            assert '<ui-calendar' not in markup and '<ui-date-picker' not in markup
    assert "import '@ui-sdk/web/input';" in markdown
    assert "import { initDatepickers } from 'flowbite';" in markdown
    assert 'flowbiteDatepicker = definePrimitive' in markdown
    assert 'initDatepickers();' in markdown and 'initAccordions' not in markdown
    assert 'npm install flowbite-datepicker' not in markdown
    assert '@source "../node_modules/flowbite";' in markdown
    plugin = (output / 'plugins/datepicker/index.html').read_text()
    assert '/docs/components/datepicker/' in plugin
    assert '<meta http-equiv="refresh"' in plugin
    assert datepicker.index('Ask Grok Build') < datepicker.index('Ask Antigravity')
    antigravity = re.search(r'href="(antigravity://open\?[^"]+)"', datepicker)
    assert antigravity and 'prompt=' in antigravity.group(1)
    assert 'components%2Fdatepicker%2Findex.md' in antigravity.group(1)

    mockups = (output / 'components/device-mockups/index.html').read_text()
    assert mockups.count('data-agentic-component="device-mockups"') == 8
    assert mockups.count('>UI SDK</button>') == 8
    parser = CodeBlocks()
    parser.feed(mockups)
    source = (project / 'content/components/device-mockups.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla device mockup markup'
    markdown = (output / 'components/device-mockups/index.md').read_text()
    snippets = list((project / 'assets/agentic/device-mockups').glob('*.html'))
    assert len(snippets) == 8
    for snippet in snippets:
        markup = snippet.read_text().strip()
        assert markup in markdown, snippet.name
        assert any(markup in code and 'flowbiteDeviceMockup = definePrimitive' in code for code in parser.blocks), snippet.name
    assert 'initAccordions' not in markdown

    drawer = (output / 'components/drawer/index.html').read_text()
    assert drawer.count('data-agentic-markup') == 13
    assert drawer.count('>UI SDK</button>') == 13
    parser = CodeBlocks()
    parser.feed(drawer)
    source = (project / 'content/components/drawer.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla drawer markup'
    markdown = (output / 'components/drawer/index.md').read_text()
    for example in (project / 'assets/agentic/drawer').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    assert "import '@ui-sdk/web/drawer'" in markdown
    assert "import '@ui-sdk/web/textarea'" in markdown
    assert 'flowbiteDatepicker = definePrimitive' in markdown
    assert 'initDrawers' in markdown and 'initCollapses' in markdown
    assert 'initAccordions' not in markdown

    breadcrumb = (output / 'components/breadcrumb/index.html').read_text()
    assert breadcrumb.count('data-agentic-markup') == 6
    assert breadcrumb.count('>UI SDK</button>') == 6
    assert not re.search(r'\{\{(?:<|&lt;)|(?:>|&gt;)\}\}|\ufffd', breadcrumb)
    parser = CodeBlocks()
    parser.feed(breadcrumb)
    source = (project / 'content/components/breadcrumb.md').read_text()
    for markup in re.findall(r'\{\{< example .*?>\}\}(.*?)\{\{< /example >\}\}', source, re.S):
        assert markup.strip() in parser.blocks, 'Incomplete vanilla breadcrumb markup'
    markdown = (output / 'components/breadcrumb/index.md').read_text()
    for example in (project / 'assets/agentic/breadcrumb').glob('*.html'):
        assert example.read_text().strip() in markdown, example.name
    assert 'flowbiteBreadcrumb = definePrimitive' in markdown
    assert 'initDropdowns' in markdown
    assert 'initAccordions' not in markdown


def main():
    source = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory(prefix='flowbite-docs-rendering-') as directory:
        project = Path(directory)
        for name in ['content', 'layouts', 'data', 'assets']:
            shutil.copytree(source / name, project / name)
        shutil.copyfile(source / 'config.yml', project / 'config.yml')
        static = project / 'static'
        static.mkdir()
        for asset in ['main.css', 'docs.js', 'flowbite.min.js', 'docs-ui-sdk.min.js']:
            (static / asset).write_text(f'/* {asset} */')
        output = project / 'output'
        log = project / 'watch.log'
        # A provider logo may be missing while assets are being added in watch
        # mode. It must not turn every docs page into a Hugo error page.
        logo = project / 'assets/icons/ai-tools/antigravity.svg'
        saved_logo = logo.read_bytes()
        logo.unlink()
        try:
            subprocess.run(['hugo', '--destination', str(output)], cwd=project,
                           check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            html = (output / 'components/chat-bubble/index.html').read_text()
            assert 'Ask Antigravity' in html and 'antigravity://open?' in html
            assert 'flowbite-ai-antigravity-mask' not in html
            assert '<svg width="16" height="16" viewBox="0 0 24 24"' in html
            print('Missing AI-tool logo renders a fallback without failing Hugo.', flush=True)
        finally:
            logo.write_bytes(saved_logo)
        # A CSS-only release must refresh both the page and its embedded examples.
        for build in range(2):
            if build:
                (static / 'main.css').write_text('/* changed without bumping the package version */')
                subprocess.run(['hugo', '--destination', str(output)], cwd=project,
                               check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            badge = (output / 'components/badge/index.html').read_text()
            for asset in static.iterdir():
                url = f'/docs/{asset.name}'
                digest = sha256(asset.read_bytes()).hexdigest()[:16]
                assert badge.count(url) >= (2 if asset.name == 'main.css' else 1), url
                assert badge.count(url) == badge.count(f'{url}?v={digest}'), url
        print('Docs and preview asset URLs match the content of each build.', flush=True)
        server = '--server' in sys.argv
        routes = []
        if server:
            # Use a clean build only to discover output paths. Every checked file
            # is replaced below with the actual response from the memory server.
            subprocess.run(['hugo', '--destination', str(output)], cwd=project,
                           check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            routes = [path.relative_to(output) for path in output.rglob('index.md')]
            routes += [Path(f'components/{slug}/index.html') for slug in COMPONENTS]
            routes.append(Path('components/forms/index.html'))
            routes += [Path(f'forms/{slug}/index.html') for slug in FORMS]
            routes += [Path(f'typography/{slug}/index.html') for slug in TYPOGRAPHY]
            routes += [Path(f'plugins/{slug}/index.html') for slug in PLUGINS]
            routes.append(Path('plugins/datepicker/index.html'))
            routes += [Path(f'getting-started/{slug}/index.html') for slug in ['ui-sdk', 'mcp-ui', 'react', 'changelog']]

        def verify():
            if server:
                for route in routes:
                    with urlopen(f'http://127.0.0.1:1416/docs/{route.as_posix()}', timeout=10) as response:
                        assert response.status == 200, route
                        (output / route).write_bytes(response.read())
            check_output(project, output)

        with log.open('w') as stream:
            command = ['hugo', '--watch', '--destination', str(output)]
            if server:
                command = ['hugo', 'server', '--disableFastRender', '--renderToMemory', '--noHTTPCache',
                           '--port', '1416']
            process = subprocess.Popen(command,
                                       cwd=project, stdout=stream, stderr=subprocess.STDOUT)
            def wait_for(predicate):
                for _ in range(300):
                    if predicate():
                        return
                    if process.poll() is not None:
                        raise AssertionError(log.read_text())
                    time.sleep(0.05)
                raise AssertionError('Rebuild timed out:\n' + log.read_text()[-2000:])
            def wait_for_rebuild(offset):
                # Editing several pages can produce more than one watch batch.
                # Wait until the last batch settles before reading its output.
                previous = ''
                changed = time.monotonic()
                def settled():
                    nonlocal previous, changed
                    current = log.read_text()[offset:]
                    if current != previous:
                        previous, changed = current, time.monotonic()
                    return re.search(r'(?:Total|Built|Rebuilt) in \d+ ms', current) and time.monotonic() - changed > 0.75
                wait_for(settled)
            try:
                wait_for(lambda: 'Press Ctrl+C to stop' in log.read_text())
                verify()
                print('Initial HTML and Markdown render passed.', flush=True)
                # Change text before shortcodes, shifting the byte offsets used
                # by Hugo. Appending text cannot detect stale shortcode offsets.
                for replacement in ['UI SDK (agentic code) tab', 'UI SDK tab']:
                    offset = len(log.read_text())
                    for route in [f'components/{slug}' for slug in COMPONENTS] + [f'forms/{slug}' for slug in FORMS] + [f'typography/{slug}' for slug in TYPOGRAPHY] + [f'plugins/{slug}' for slug in PLUGINS]:
                        target = project / f'content/{route}.md'
                        original = 'UI SDK tab' if 'agentic code' in replacement else 'UI SDK (agentic code) tab'
                        target.write_text(target.read_text().replace(original, replacement))
                    wait_for_rebuild(offset)
                    verify()
                    print(f'Changed text before component shortcodes: {replacement}', flush=True)
                for file, suffix in [
                    ('content/getting-started/ui-sdk.md', '\nRender check: ✓.\n'),
                    ('content/getting-started/mcp-ui.md', '\nRender check: ✓.\n'),
                    ('data/sidebar.yml', '\n# Render check\n'),
                    ('layouts/_partials/markdown/page.html', '\n{{- /* Render check */ -}}\n'),
                ]:
                    offset = len(log.read_text())
                    target = project / file
                    target.write_text(target.read_text() + suffix)
                    wait_for_rebuild(offset)
                    verify()
                    print(f'Watch rebuild passed: {file}', flush=True)
            finally:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


if __name__ == '__main__':
    main()
