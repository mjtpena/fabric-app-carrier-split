import type { DemoScript } from '@x10/shared/demo';

export const script: DemoScript = {
  title: 'Carrier Split: daily parcel allocation across frozen carrier caps',
  persona: 'demo-admin',
  scenes: [
    {
      id: 'hook',
      say: [
        'Peak parcel volume freezes the cheapest carrier solid before noon.',
        'Carrier Split maps every ship day as four winter rivers splitting from the warehouse headwaters.',
      ],
      async run(h) {
        await h.goto('/', 'demo-admin');
        await h.pause(2000);
      },
    },
    {
      id: 'lenses',
      say: [
        'Each river is as wide as the parcels it carries, and bank ice thickens as utilisation approaches the hard cap.',
        'At one hundred percent, Northstar freezes over and overflow spills into a copper surcharge channel.',
      ],
      async run(h) {
        await h.click(h.page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: /Cost/ }));
        await h.pause(1500);
        await h.click(h.page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: /Utilisation/ }));
        await h.pause(1500);
      },
    },
    {
      id: 'today-focus',
      say: [
        'The Today panel ranks carriers above ninety percent of cap and open exceptions.',
        'Selecting Northstar isolates its channel and highlights the overflow surcharge.',
      ],
      async run(h) {
        await h.click(h.page.getByRole('button', { name: /Northstar Parcel/ }).first());
        await h.pause(1800);
      },
    },
    {
      id: 'whatif',
      say: [
        'Raising Northstar capacity in the live what-if thaws the ice and drops total daily spend immediately.',
      ],
      async run(h) {
        const slider = h.page.getByTestId('cap-slider-NRTH');
        await slider.fill('130');
        await h.pause(1800);
      },
    },
    {
      id: 'view-as',
      say: [
        'Switching to Shipping lead locks the capacity handles so floor teams see the published split without altering caps.',
      ],
      async run(h) {
        await h.click(h.page.getByRole('button', { name: /Shipping lead/ }));
        await h.pause(1500);
        await h.click(h.page.getByRole('button', { name: /Logistics planner/ }));
        await h.pause(1000);
      },
    },
    {
      id: 'upgrade-desk',
      say: [
        'Shipments that cannot meet their promise land on the Upgrade desk with the exact express upgrade delta.',
        'Approving an express upgrade resolves the exception and keeps the customer promise intact.',
      ],
      async run(h) {
        await h.goto('/upgrades', 'demo-admin');
        await h.pause(1200);
        await h.click(h.page.getByRole('button', { name: 'Approve express' }).first());
        await h.pause(1800);
      },
    },
    {
      id: 'outro',
      say: [
        'Every parcel routed at minimum cost, every cap respected, and every exception priced before dispatch.',
      ],
      async run(h) {
        await h.goto('/weir', 'demo-admin');
        await h.pause(2000);
      },
    },
  ],
};
