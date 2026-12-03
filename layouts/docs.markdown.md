# {{ .Title }}

{{ .Description }}

Source: {{ printf "https://flowbite.com%s" .RelPermalink }}

{{ partial "markdown/page.html" . }}
