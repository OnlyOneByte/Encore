<!-- 00-shell §7: an admin URL with no screen (or an unknown id) answers inside the admin layout, so a signed-in admin
  keeps the shell and its tabs. It reads only `page.status`, and never echoes the URL or the message. -->
<script lang="ts">
	import { page } from '$app/state';
	import { t } from '$lib/copy/en-admin';
</script>

<div class="page" data-ui="enc" data-region="admin-error">
	<h1 tabindex="-1">{page.status === 404 ? t.admin.common.notFound : t.admin.common.error}</h1>
</div>

<style>
	h1 {
		margin: 0;
		font-family: var(--enc-font-family-sign);
		font-size: var(--enc-font-size-phone-heading);
	}
</style>
