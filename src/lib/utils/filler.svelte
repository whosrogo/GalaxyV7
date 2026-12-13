<script lang="ts">
	let { text = '(-)' }: { text?: string } = $props();
</script>

<p class="shortcut" aria-hidden="true"><a>{text}</a></p>

<style>
	.shortcut {
		position: absolute;
		opacity: 1;
		font-size: 5px;
		color: transparent;
	}
</style>
