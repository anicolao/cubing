<script lang="ts">
  interface Props {
    seed: string
    failure: string
    error: string
    copied?: boolean
  }
  let { seed, failure, error = $bindable(), copied = $bindable(false) }: Props = $props()

  async function copy() {
    try {
      await navigator.clipboard.writeText(seed)
      copied = true
    } catch {
      error = failure
    }
  }
</script>

<button data-owner type="button" class="link" onclick={copy}>{copied ? 'Copied' : 'Copy seed'}</button>
