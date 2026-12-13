/**
 * Old Franchise Genesis data-room URL. The live room is Radar.
 * Query strings are kept so filtered bookmarks still land on the same view.
 */
export async function getServerSideProps(context) {
  const url = context.req?.url || '';
  const search = url.includes('?') ? url.slice(url.indexOf('?')) : '';
  return {
    redirect: {
      destination: `/dashboard/radar${search}`,
      permanent: false,
    },
  };
}

export default function GenesisDataRoomRedirect() {
  return null;
}
